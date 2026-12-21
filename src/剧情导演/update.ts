// 剧情导演推进管线（虽名不副实但暂不改名）
import { chatCompletion, maskBaseUrl, 诊断接口配置 } from './api';
import { getSettings } from './settings';
import { useDeathStore, useDebugStore, useStateStore, useUpdatingStore } from './state';
import { loadData, 读取楼层之前账本, 楼层快照为手改, discardSnapshotAt, 保存推进结果 } from './快照';
import { 合并内置记忆, 读取待合并内置记忆, 移除已合并内置记忆, 触发异步内置记忆压缩 } from './导演记忆';
import {
  读离线状态, 记推进失败, 清推进失败, 熔断阈值, 熔断可放行,
  读书纲覆盖, 写书纲覆盖, 读玩家纸条, 写玩家纸条, 消费玩家纸条, 读聊天内置记忆, 写聊天内置记忆,
} from './运行状态';
import { 需要生成书纲, 判定已有历史上下文, 新档书纲顺延轮数, type 书纲覆盖 } from './书纲';
import type { Settings, 待读项, 导演账本 } from './schema';
import { useHost } from './host';
import { sync编剧备忘, sync本幕指令 } from './注入';
import { toastError, toastInfo, toastSuccess, toastWarning, 设提示档位 } from './toast';
import { 请求并校验 as 共用请求并校验 } from '../共用/模型往返';
import { 解析导演载荷 } from './解析';
import { 应用引擎输出, 推导角色定位, 是过客角色 } from './账本数据';
import { 构造本幕指令, 取命运规则 } from './引擎规则';
import { 核验章末, 维护契约, 强制开新章, 渲染章末复盘 } from './章契约';
import { 采集本轮输入, 最新AI回复楼层 } from './取料';
import { 盖章证据 } from './证据链';
import { 校验镜头外改动, 镜头外审计行 } from './镜头外';
import { 写回被改变计数 } from './推进写回';
import { 渲染核验结论, 渲染核验说明, 渲染本幕意图 } from './可观测摘要';
import { 执行导演后置质检, 应用导演后置质检 } from './决策模型';
import { 取不知情说法 } from './知情';

let isUpdating = false;
let pendingRetry = false;
let 补推定时器: ReturnType<typeof setTimeout> | null = null;
const RETRY_DELAY_MS = 1500;
let runSeq = 0;

const normRef = (v: unknown): string => String(v ?? '').trim().toUpperCase();
const idxSet = (list?: { 记忆引用: string }[]): Set<string> => new Set((list ?? []).map(x => normRef(x.记忆引用)).filter(Boolean));
const readLastFloor = (fb: number): number => { try { return useHost().chat.lastMessageId(); } catch { return fb; } };
const readChatId = (): string | null => { try { return useHost().chat.currentChatId(); } catch { return null; } };

export function 校验导演载荷(候选: any): any {
  if (!候选 || typeof 候选 !== 'object' || Array.isArray(候选)) throw Error('AI 返回的不是 JSON 对象');
  const miss = ['上一幕核验', '下一幕'].filter(k => !(k in 候选));
  if (miss.length) throw Error(`AI 返回的 JSON 缺少必需的键: ${miss.join(' / ')}（补丁协议下这两个是锚点，每轮都要有）`);
  return 候选;
}

export function 更新待读队列(
  旧队列: 待读项[] | undefined,
  已读引用: string[],
  载荷: any,
  楼层: number,
  本轮索引?: { 记忆引用: string }[],
): 待读项[] {
  const seen = new Set((已读引用 ?? []).map(normRef));
  const allowed = idxSet(本轮索引);
  const out: 待读项[] = [];
  for (const x of 旧队列 ?? []) {
    const ref = normRef(x.记忆引用);
    if (ref && !seen.has(ref)) out.push({ ...x, 记忆引用: ref });
  }
  for (const raw of Array.isArray(载荷?.候选证据) ? 载荷.候选证据 : []) {
    const ref = normRef(raw);
    if (!ref || !allowed.has(ref)) continue;
    const cur = out.find(x => x.记忆引用 === ref);
    if (cur) {
      cur.理由 = '导演再次从当前索引申请';
      cur.目标 = cur.目标 || '导演申请补充';
      continue;
    }
    const prevCnt = (旧队列 ?? []).find(x => normRef(x.记忆引用) === ref)?.已读次数 ?? 0;
    out.push({ 记忆引用: ref, 理由: '导演从当前索引申请补充', 目标: '导演申请补充', 入队楼层: 楼层, 已读次数: seen.has(ref) ? prevCnt + 1 : prevCnt });
  }
  return out;
}

export function 筛索引外申请(载荷: any, 本轮索引?: { 记忆引用: string }[]): string[] {
  const allowed = idxSet(本轮索引);
  const out: string[] = [];
  for (const raw of Array.isArray(载荷?.候选证据) ? 载荷.候选证据 : []) {
    const ref = normRef(raw);
    if (ref && !allowed.has(ref) && !out.includes(ref)) out.push(ref);
  }
  return out;
}

export function 决定续演视角(账本: 导演账本, 载荷: any, 当前视角: string): string {
  const fates = 账本.角色命运 ?? [];
  const find = (id: string) => fates.find(x => x.角色ID === id) ?? null;
  const active = (m: any) => !!m && (m.状态 === '活跃' || m.状态 === '受伤');
  const carries = (m: any) => !!m && [...(m.独立目标 ?? []), ...(m.未竟计划 ?? [])].some(x => String(x ?? '').trim() !== '');
  const valid = (id: string, allowCore = false) => {
    const m = id ? find(id) : null;
    return !!id && id !== 当前视角 && !!m && !是过客角色(m, 账本) && active(m) && (carries(m) || (allowCore && 推导角色定位(m, 账本) === '核心'));
  };
  const pick = String(载荷?.续演视角 ?? '').trim();
  if (valid(pick, true)) return pick;
  const prev = String(账本.续演视角 ?? '').trim();
  if (valid(prev)) return prev;
  return fates
    .filter(m => valid(m.角色ID))
    .sort(
      (a, b) =>
        (推导角色定位(a, 账本) === '核心' ? 0 : 1) - (推导角色定位(b, 账本) === '核心' ? 0 : 1) ||
        (Number(b.登场场数) || 0) - (Number(a.登场场数) || 0) ||
        (b.未竟计划 ?? []).length + (b.独立目标 ?? []).length - ((a.未竟计划 ?? []).length + (a.独立目标 ?? []).length),
    )[0]?.角色ID ?? '';
}

const 空构造 = (msg: string): ReturnType<typeof 构造本幕指令> => ({
  指令: null, 调整: [msg], 顶回更新: {}, 催办更新: [], 对手行动更新: {},
  被改变更新: { 连续被改变: 0, 连续被改变冲突: '' }, 强度更新: {},
});

export function 选择本轮温度(
  账本: 导演账本,
  书纲覆盖: 书纲覆盖 | null | undefined,
  settings: Settings,
  暂缓催戏 = false,
  书纲选项?: { 已有历史上下文?: boolean; 新档延后轮数?: number },
): { 温度: number; 原因: string } {
  const recon = settings.接口.对账温度;
  const creative = settings.接口.温度;
  if (settings.导演.平静模式 || 暂缓催戏) {
    return { 温度: recon, 原因: 暂缓催戏 && !settings.导演.平静模式 ? '暂缓催戏·仅记账' : '平静模式·仅记账' };
  }
  const done = Number(账本.已分析轮数) || 0;
  const takeover = settings.导演.接管轮数;
  if (done + 1 < takeover) return { 温度: recon, 原因: '冷启动·仅记账' };
  const closing = 账本.章回?.进度 === '收束' || !!账本.收官请求 || !!账本.已剧终;
  const needOutline = 需要生成书纲(账本.书纲 ?? null, 书纲覆盖, done, takeover, closing, 书纲选项);
  const needChapter = !账本.章回 || 账本.章回.进度 === '已完结' || (!账本.章回.契约 && !!账本.当前指令);
  if (!needOutline && !needChapter) return { 温度: recon, 原因: '常规对账与契约维护' };
  return { 温度: creative, 原因: [...(needOutline ? ['写书纲'] : []), ...(needChapter ? ['开新章'] : [])].join('+') };
}

export function 中止导演推进(原因 = '总开关已关闭'): void {
  if (补推定时器 !== null) { clearTimeout(补推定时器); 补推定时器 = null; }
  pendingRetry = false;
  if (isUpdating) {
    console.info(`[剧情导演] 已中止在途推进（${原因}）`);
    try { useUpdatingStore().cancel(); } catch { /* ignore */ }
  }
}

export async function updateDirector(force = false, 来源 = '消息'): Promise<void> {
  if (补推定时器 !== null) {
    clearTimeout(补推定时器);
    补推定时器 = null;
  }
  if (!getSettings().启用导演) {
    pendingRetry = false;
    if (force) toastWarning('剧情导演总开关已关闭，请先开启后再推进', '剧情导演');
    else console.info(`[剧情导演] 总开关已关闭，已跳过本次推进（来源: ${来源}）`);
    return;
  }
  if (isUpdating) {
    if (!force) pendingRetry = true;
    console.warn(`[剧情导演] 上一次推进尚未完成${force ? ', 已跳过本次推进' : ', 这轮结束后补推一次'}`);
    return;
  }
  isUpdating = true;
  const 发起聊天 = readChatId();
  console.info(`[剧情导演] 触发推进 #${++runSeq}（来源: ${来源}${force ? '、手动' : ''}）`);
  const debugStore = useDebugStore();
  const updatingStore = useUpdatingStore();
  const abortSignal = updatingStore.start('导演编排中…');
  const 开始时刻 = Date.now();
  let parsed: any = null;
  let parseError: Error | null = null;
  try {
    const settings = getSettings();
    设提示档位(settings.导演.提示条);
    const diag = 诊断接口配置(settings.接口);
    if (!diag.可用) {
      console.warn('[剧情导演] 接口未配置完成, 已拦截本次推进:', diag.类别);
      toastError(`剧情导演: ${diag.提示}`, '剧情导演·接口未就绪');
      return;
    }
    const 离线 = 读离线状态();
    if (离线.自动暂停 && !force) {
      if (!熔断可放行(离线)) { console.warn(`[剧情导演] 引擎已暂停（熔断，连败 ${离线.连败次数} 次），本次推进跳过`); return; }
      console.info('[剧情导演] 熔断冷却已过，放行一次试探（成功即恢复）');
    }
    if (useHost().chat.isGroupChat()) { toastWarning('剧情导演: 首版不支持群聊, 已暂停(请在单聊中使用)', '剧情导演'); return; }
    let data = loadData();
    if (data.已剧终) {
      if (force) toastWarning('剧情导演: 已剧终——如需继续, 请先在面板点「清除已剧终」', '剧情导演');
      else console.info('[剧情导演] 已剧终, 自动路径整体跳过(不调引擎、不注入)');
      return;
    }
    const 目标AI楼 = 最新AI回复楼层(useHost());
    if (force && 目标AI楼 >= 0 && (Number(data.处理到楼层) || 0) >= 目标AI楼 && !楼层快照为手改(目标AI楼)) {
      const 上一楼 = 读取楼层之前账本(目标AI楼);
      if (上一楼) {
        data = 上一楼;
        console.info(`[剧情导演] 同楼层手动重推 #${目标AI楼}：已回读上一楼账本快照 #${上一楼.锚点楼层} 作为本轮基线`);
      }
    }
    const startLast = Math.max(0, useHost().chat.lastMessageId());
    const clearFloor = Number(data.清空层) || 0;
    const preMem = 读取待合并内置记忆(发起聊天 ?? '', startLast, clearFloor);
    if (preMem.length) data = { ...data, 内置记忆: 合并内置记忆(data.内置记忆, preMem, startLast, clearFloor) };

    const outlineOv = 读书纲覆盖();
    const note = 读玩家纸条();
    const collected = await 采集本轮输入(useHost(), data, settings, force, outlineOv, note, abortSignal);
    if (!collected.成功) {
      if (force) toastWarning('剧情导演: 没有可分析的AI回复(请确认已生成至少一条AI回复)', '剧情导演');
      else console.warn('[剧情导演] 未找到新的AI回复(清空后或仅剩旧楼层), 跳过本次推进');
      return;
    }
    const { recent, reply, messages } = collected.输入;
    debugStore.开始新记录({
      time: Date.now(), model: settings.接口.模型,
      replyIds: recent.map(m => m.message_id), replyPreview: reply.slice(0, 150),
      request: messages.map(m => `【${m.role === 'system' ? '系统指令' : m.role === 'user' ? '用户' : '助手'}】\n${m.content}`).join('\n\n────────\n\n'),
    });
    const anchorFloor = recent[recent.length - 1].message_id;
    const 新楼层 = anchorFloor > (Number(data.处理到楼层) || 0);
    const 本轮温度 = 选择本轮温度(data, outlineOv, settings, note.暂缓轮数 > (新楼层 ? 1 : 0), {
      已有历史上下文: 判定已有历史上下文(data, anchorFloor, collected.输入.索引项.length),
      新档延后轮数: 新档书纲顺延轮数,
    });
    console.info(`[剧情导演] 开始推进 (使用最近 ${recent.length} 条回复: #${recent.map(m => m.message_id).join(', #')} · 温度 ${本轮温度.温度} [${本轮温度.原因}])`);
    toastInfo(`外部编剧正在编排本幕…（最近 ${recent.length} 条回复）`, '剧情导演');
    const round = await 共用请求并校验({
      messages, 预填充: settings.导演.预填充, signal: abortSignal,
      发请求: (msgs, opts) => chatCompletion(msgs, { ...opts, temperature: 本轮温度.温度 }),
      解析: content => {
        const r = 解析导演载荷(content);
        if (r.成功) return r.载荷;
        const e = Error(r.原因); e.name = r.截断 ? '截断' : '解析'; throw e;
      },
      校验: 候选 => 校验导演载荷(候选),
      判断错误: (err, stage) => { parseError = err; return stage === '请求' ? '接口' : '反馈'; },
      名字: '剧情导演', 结构失败标签: '编排失败', 中断文案: '用户已中断本次导演推进',
      取重试理由: err => (/JSON|解析/.test(err.message ?? '') ? 'AI 返回的 JSON 不完整' : 'AI 返回格式不符合要求'),
      记日志: rec => debugStore.record(rec),
      报进度: txt => { updatingStore.message = txt; },
    });
    parsed = round.parsed;
    if (!getSettings().启用导演) { pendingRetry = false; console.warn('[剧情导演] 编排期间总开关已关闭, 本轮结果作废(不落盘、不注入、不压记忆)'); return; }
    if (已换聊天(发起聊天)) {
      console.warn('[剧情导演] 编排期间切换了聊天, 本轮结果作废(没有写进任何聊天)');
      toastWarning('剧情导演: 编排期间切换了聊天, 这一轮结果已作废(回到原聊天后下一条消息会重新编排)', '剧情导演');
      return;
    }

    const 本次抉择 = data.死亡抉择;
    const 平静 = !!settings.导演.平静模式;
    const 暂缓冷静 = !平静 && note.暂缓轮数 > (新楼层 ? 1 : 0);
    const prevUnsent = (Number(data.平静场数) || 0) > 0 || note.暂缓轮数 > 0;
    const 应用 = 应用引擎输出(data, parsed, anchorFloor, {
      保护角色: settings.导演.保护角色 ?? [],
      正文楼层: recent.map(m => m.message_id),
      正文全文: reply,
      已核引用: [...new Set([...(collected.输入.已读引用 ?? []), ...(collected.输入.索引项 ?? []).map(x => normRef(x?.记忆引用))].map(normRef).filter(Boolean))],
      无外部记忆: !!collected.输入.无可用记忆,
      书纲重写: !!outlineOv.请求重写,
      书纲覆盖: outlineOv,
      平静: 平静 || 暂缓冷静,
      上一道未下发: prevUnsent,
      接管轮数: settings.导演.接管轮数,
    });
    let 账本 = 应用.账本;
    let 章末复盘 = '';
    if (!平静 && !暂缓冷静) {
      const sameCh = !!data.章回 && !!账本.章回 && Number(data.章回.章号) === Number(账本.章回.章号);
      const chEnd = sameCh ? 核验章末(账本, reply, 应用.核验.义务核对 ?? null, null, false) : { 结果: [], 应撤下: [], 应加码: [], 拒绝: [] as string[] };
      if (chEnd.拒绝.length) 应用.拒绝.push(...chEnd.拒绝);
      if (应用.换章结账?.结果.length) {
        章末复盘 = 渲染章末复盘(应用.换章结账.契约, 应用.换章结账.结果, 账本.张力?.最近节拍 ?? [], 应用.换章结账.章号);
      } else if (chEnd.结果.length) {
        章末复盘 = 渲染章末复盘(data.章回?.契约 ?? 账本.章回?.契约, chEnd.结果, 账本.张力?.最近节拍 ?? [], Number(data.章回?.章号 ?? 账本.章回?.章号) || undefined);
      }
      if ((Number(data.已分析轮数) || 0) + 1 >= settings.导演.接管轮数) {
        const nextAct = parsed?.下一幕 as any;
        const baseOpt = { 自报场数: nextAct?.预计场数, 章调: String(nextAct?.章调 ?? ''), 保护角色: settings.导演.保护角色 ?? [] };
        应用.拒绝.push(
          ...强制开新章(账本, { ...baseOpt, 分量: String(nextAct?.章分量 ?? ''), 楼层: anchorFloor, 上一轮章号: Number(data.章回?.章号) || 0 }).拒绝,
          ...维护契约(账本, { ...baseOpt, 分量: String(nextAct?.章分量 ?? '推进'), 平静: 平静 || 暂缓冷静, 契约维护: (parsed as any)?.契约维护 ?? null, 接管轮数: settings.导演.接管轮数 }).拒绝,
        );
      }
    }
    if (outlineOv.请求重写 && parsed?.书纲) 写书纲覆盖({ ...outlineOv, 请求重写: false });
    账本.已分析轮数 = (data.已分析轮数 ?? 0) + 1;
    账本.记忆审计 = { ...collected.输入.记忆审计, 主AI召回: [...(collected.输入.已召回 ?? [])] };
    const validIdx = collected.输入.记忆来源 === '内置记忆'
      ? [...(collected.输入.索引项 ?? []), ...(账本.内置记忆 ?? []).map(x => ({ 记忆引用: x.编码 })), ...(data.内置记忆 ?? []).map(x => ({ 记忆引用: x.编码 }))]
      : collected.输入.索引项;
    账本.待读队列 = 更新待读队列(data.待读队列, collected.输入.已读引用, parsed, anchorFloor, validIdx);
    if (!String(账本.当前视角 ?? '').trim()) { try { const n = useHost().persona.name(); if (n) 账本.当前视角 = n; } catch { /* ignore */ } }

    const 新死亡 = 应用.核验.主角死亡;
    const 真实命运 = 取命运规则(settings.导演.强度档位).主角死亡续演;
    const 续演视角 = 真实命运 ? 决定续演视角(账本, parsed, data.当前视角) : '';
    const pauseInject = 真实命运 ? 新死亡 && !续演视角 : 新死亡;
    const 构造 = 平静
      ? 空构造('平静模式：只记账，不下令（本幕不生成指令，节拍与必演一律不动）')
      : 暂缓冷静
        ? 空构造('暂缓催戏：只记账，不下令（本幕不生成指令，节拍与必演一律不动）')
        : 构造本幕指令({
            旧指令: data.当前指令, 下一幕: parsed.下一幕, 账本, 核验: 应用.核验,
            档位: settings.导演.强度档位, 红线: settings.导演.红线 ?? [], 楼层: anchorFloor, 暂停注入: pauseInject,
            阈值: { 高: settings.导演.连续高阈值, 低: settings.导演.连续低阈值 },
            接管轮数: settings.导演.接管轮数, 结构规则优先: settings.导演.结构规则优先,
            拒绝: 应用.拒绝, 沿用: 应用.沿用, 已召回: collected.输入.已召回, 保护角色: settings.导演.保护角色 ?? [], 上一道未下发: prevUnsent,
          });
    if (平静 || 暂缓冷静) {
      账本.平静场数 = (Number(data.平静场数) || 0) + (新楼层 ? 1 : 0);
    } else {
      账本.平静场数 = 0;
      账本.当前指令 = 构造.指令;
      if (构造.指令) 账本.下一指令编号 = 构造.指令.编号 + 1;
    }
    if (账本.收官请求) {
      const 原步 = Math.max(0, Number(data.终局步) || 0);
      const 已走 = 构造.指令 && 新楼层 && 原步 === 0 ? 1 : 原步;
      账本.终局步 = 构造.指令 && 新楼层 ? Math.min(5, 已走 + 1) : 已走;
    } else {
      账本.终局步 = 0;
    }
    const curCh = Number(账本.章回?.章号) || 0;
    for (const id of 构造.催办更新 ?? []) { const f = 账本.伏笔.find(x => x.编号 === id); if (f) f.最近催办章 = curCh; }
    if (构造.收章 && 账本.章回 && 账本.章回.进度 !== '已完结') {
      账本.章回.进度 = '已完结';
      console.info(`[剧情导演] 收束预算用尽(收束 ${Math.max(0, 账本.已分析轮数 - (Number(账本.章回.收束起始场) || 0) + 1)} 场): 已由代码把第 ${账本.章回.章号} 章置为「已完结」, 下一轮请开新章`);
    }
    盖章证据(账本, collected.输入.已读引用, collected.输入.记忆审计.歧义, collected.输入.记忆审计.失败原因, recent.map(m => m.message_id), [...collected.输入.已读引用, ...collected.输入.记忆审计.缺失], !!collected.输入.无可用记忆);
    const curAct = Number(账本.已分析轮数) || 0;
    for (const cand of collected.输入.镜头外候选 ?? []) {
      const bad = 校验镜头外改动(账本, cand.角色ID, cand.独立目标);
      if (bad) {
        const rej = `镜头外推进被拒: ${bad}`;
        应用.拒绝.push(rej);
        构造.调整.push(`拒绝·${rej}`);
        if (账本.当前指令) 账本.当前指令.代码调整 = [...构造.调整];
        continue;
      }
      const m = 账本.角色命运.find(x => x.角色ID === cand.角色ID);
      if (m) m.最后推进幕 = curAct;
    }
    const 镜头外日志 = 镜头外审计行(collected.输入.镜头外候选 ?? []);
    for (const [name, cnt] of Object.entries(构造.顶回更新)) { const c = 账本.冲突.find(x => x.名 === name); if (c) c.顶回次数 = cnt; }
    for (const [name, act] of Object.entries(构造.对手行动更新 ?? {})) {
      const c = 账本.冲突.find(x => x.名 === name);
      if (c) { c.最后行动幕 = act; c.最后行动天 = Number(账本.世界时间?.天数) || 0; }
    }
    写回被改变计数(账本, 构造, !!构造.指令);
    账本.上一幕核验 = {
      已执行: !!应用.核验.已执行,
      ...(应用.核验.被改变 ? { 被改变: true } : {}),
      ...(应用.核验.核验来源 ? { 核验来源: 应用.核验.核验来源 } : {}),
      说明: String(应用.核验.说明 ?? ''),
      顶回冲突: String(应用.核验.顶回冲突 ?? ''),
      ...(String(应用.核验.被阻止证据 ?? '').trim() ? { 被阻止证据: String(应用.核验.被阻止证据).trim() } : {}),
    };
    账本.提醒冷却 = { ...(账本.提醒冷却 ?? {}), ...(collected.输入.提醒冷却更新 ?? {}) };
    账本.死亡抉择 = '';
    if (新死亡 && (!真实命运 || !续演视角)) {
      账本.待决死亡 = true;
      useDeathStore().markPending();
      toastWarning(真实命运 ? '剧情导演: 主角死亡且没有可继续的视角——请选择复活或剧终' : '剧情导演: 检测到主角死亡——请在本幕面板中做出抉择(未抉择前暂停注入新指令)', '剧情导演');
    } else if (新死亡 && 真实命运) {
      账本.待决死亡 = false;
      账本.续演视角 = 续演视角;
      账本.当前视角 = 续演视角;
      useDeathStore().settle();
      toastWarning(`剧情导演: 主角死亡——已安排视角转移续演(新视角「${续演视角}」); 死亡后果保留, 可在面板选择复活或剧终`, '剧情导演');
    } else if (本次抉择) {
      账本.待决死亡 = false;
      useDeathStore().settle();
      console.info(`[剧情导演] 已消费死亡抉择「${本次抉择}」, 注入恢复`);
    } else {
      账本.待决死亡 = data.待决死亡;
    }

    const liveLast = readLastFloor(anchorFloor);
    const maxFloor = liveLast >= 0 ? liveLast : anchorFloor;
    const diskMem = 读聊天内置记忆();
    const mergedMem = 合并内置记忆(diskMem.length ? diskMem : data.内置记忆, 读取待合并内置记忆(发起聊天 ?? '', maxFloor, clearFloor), maxFloor, clearFloor);
    if (mergedMem.length) 账本.内置记忆 = mergedMem;
    else delete 账本.内置记忆;

    let 后置质检备注: string[] = [];
    if (!平静 && !暂缓冷静 && settings.决策?.启用 && settings.决策?.后置质检) {
      const 质检镜头外 = (collected.输入.镜头外候选 ?? []).map(c => ({ 角色ID: c.角色ID, 不知情: collected.输入.不知情表 ? 取不知情说法(collected.输入.不知情表, c.角色ID) : [] }));
      const 质检结果 = await 执行导演后置质检({ settings, 旧账本: data, 新账本: 账本, 正文: reply, 已读纪要: collected.输入.纪要块, 镜头外候选: 质检镜头外, signal: abortSignal });
      if (abortSignal.aborted) throw new Error('aborted');
      if (!getSettings().启用导演 || 已换聊天(发起聊天)) { pendingRetry = false; console.warn('[剧情导演] 后置质检期间已停用或切换聊天，本轮结果作废'); return; }
      const 质检应用 = 应用导演后置质检({ 旧账本: data, 新账本: 账本, 质检结果, 处置: settings.决策.质检处置 ?? '仅告警' });
      if (质检应用.备注.length > 0) { 后置质检备注 = 质检应用.备注; console.info('[剧情导演·后置质检]', 质检应用.备注.join('；')); }
      if (质检应用.拦截数 > 0) {
        账本 = 质检应用.账本;
        if (新死亡 && 质检结果?.命中.some(h => h.维度 === 'grounding' && h.目标 === `角色死亡:${data.当前视角}`)) {
          账本.待决死亡 = data.待决死亡; 账本.当前视角 = data.当前视角; 账本.续演视角 = data.续演视角;
          if (账本.待决死亡) useDeathStore().markPending(); else useDeathStore().settle();
        }
      }
    }

    const 落盘 = 保存推进结果(账本, anchorFloor);
    const stateStore = useStateStore();
    if (!落盘.落盘) {
      try { stateStore.data = loadData(); } catch (e) { console.error('[剧情导演] 落盘失败后重读账本也失败, 界面保持不动:', e); }
      throw new Error('账本没能落盘(楼层可能已被删除或变量写入失败), 界面已回到上一次保存的账本');
    }
    if (mergedMem.length) 移除已合并内置记忆(发起聊天 ?? '', mergedMem);

    const consumed = 消费玩家纸条(读玩家纸条(), { 扣纸条: !!note.内容 && note.剩余轮数 > 0, 扣暂缓: note.暂缓轮数 > 0 && 新楼层 });
    if (consumed.有变化) {
      写玩家纸条(consumed.下一份);
      if (consumed.纸条到期) console.info('[剧情导演] 玩家场外纸条已按设定轮数执行完毕并自动清除');
      if (consumed.暂缓到期) { console.info('[剧情导演] 临时暂缓催戏轮数已到期，自动恢复正常编排'); toastInfo('剧情导演: 临时暂缓催戏已到期，下一轮起恢复正常编排', '剧情导演'); }
    }

    stateStore.data = 落盘.数据;
    清推进失败();

    const 导演备注 = [渲染核验说明(应用.核验), 渲染本幕意图(落盘.数据.章回?.契约?.章调)].filter(Boolean);
    debugStore.record({
      time: Date.now(),
      备注: [
        `[代码] 分析轮数=${落盘.数据.已分析轮数} · 温度=${本轮温度.温度}（${本轮温度.原因}）`,
        `[代码] ${渲染核验结论(应用.核验)}`,
        ...导演备注.map(行 => `[导演] ${行}`),
        ...(构造.调整.length > 0 ? 构造.调整.map(行 => `[代码] ${行}`) : ['[代码] 本轮无代码规则介入']),
        `[代码] ${镜头外日志}`,
        ...后置质检备注.map(行 => `[决策质检] ${行}`),
        ...(章末复盘 ? [`[代码] ${章末复盘.split('\n').join(' / ')}`] : []),
      ],
    });

    const nowSettings = getSettings();
    if (nowSettings.启用导演 && nowSettings.导演.注入世界书条目) {
      sync编剧备忘(落盘.数据, true, nowSettings).catch(e => console.error('[剧情导演] 同步编剧备忘失败:', e));
    }
    sync本幕指令(落盘.数据, nowSettings, !!落盘.数据.待决死亡);

    const 用时秒 = Math.max(0, Math.round((Date.now() - 开始时刻) / 1000));
    const tk = settings.导演.接管轮数;
    const 冷启动中 = 落盘.数据.已分析轮数 < tk;
    const chProg = 落盘.数据.章回 ? `第 ${落盘.数据.章回.章号} 章 · ${落盘.数据.章回.进度}` : 冷启动中 ? '(冷启动·仅记账)' : '(仅记账)';
    console.info(`[剧情导演] 编排完成: ${chProg} · 用时 ${用时秒}s (伏笔 ${落盘.数据.伏笔.length}, 冲突 ${落盘.数据.冲突.length}, 弧线 ${落盘.数据.弧线.length})`);
    const hasContract = !!(落盘.数据.章回?.契约 && (落盘.数据.章回.契约.义务 ?? []).length > 0);
    const 完成文案 = hasContract
      ? `编排完成：第 ${落盘.数据.章回!.章号} 章（${落盘.数据.章回!.契约!.义务.length} 条义务）· 用时 ${用时秒}s`
      : 冷启动中
        ? `已记账（冷启动 第 ${落盘.数据.已分析轮数}/${Math.max(1, tk - 1)} 轮 · 第 ${tk} 轮起下令）· 用时 ${用时秒}s`
        : `已记账（${平静 || 暂缓冷静 ? '平静/暂缓' : '暂无契约'}）· 用时 ${用时秒}s`;
    toastSuccess(`剧情导演: ${完成文案}`, '剧情导演');

    if (nowSettings.启用导演 && collected.输入.记忆来源 === '内置记忆') {
      void 触发异步内置记忆压缩({
        host: useHost(), 设置: nowSettings, chatId: 发起聊天 ?? '', 锚点楼层: anchorFloor, 清空层: clearFloor,
        已有记忆: 落盘.数据.内置记忆 ?? [], 当前时间文本: 落盘.数据.世界时间?.文本,
        主角名: String(落盘.数据.当前视角 ?? '').trim() || undefined, 正在推进: () => isUpdating,
        安全落盘: item => {
          if (!getSettings().启用导演) return false;
          const cur = stateStore.data;
          const curAnchor = Number(cur.锚点楼层) || 0;
          const curLast = readLastFloor(-1);
          if ((curLast >= 0 && curLast < item.结束楼层) || curAnchor < item.结束楼层) return false;
          const lim = curLast >= 0 ? Math.min(curAnchor, curLast) : curAnchor;
          const dm = 读聊天内置记忆();
          const merged = 合并内置记忆(dm.length ? dm : cur.内置记忆, [item], lim, Number(cur.清空层) || 0);
          const ok = 写聊天内置记忆(merged);
          if (ok) stateStore.data = { ...cur, 内置记忆: merged };
          return ok;
        },
      });
    }
  } catch (error) {
    if (abortSignal.aborted) {
      debugStore.record({ time: Date.now(), error: '', 备注: ['用户中断了本次推进(不是失败)'] });
      toastInfo('剧情导演: 推进已中断', '剧情导演');
      return;
    }
    console.error('[剧情导演] 推进失败:', error);
    if (已换聊天(发起聊天)) {
      debugStore.record({ time: Date.now(), error: '', 备注: ['编排期间切换了聊天, 本轮失败不计入当前聊天的熔断'] });
      return;
    }
    const s = getSettings();
    const stack = error instanceof Error ? (error.stack ?? '') : '';
    const msg = error instanceof Error ? error.message : String(error);
    debugStore.record({
      time: Date.now(),
      error: [
        '[剧情导演] 推进失败',
        `阶段: ${parseError && parsed === null ? 'JSON 解析' : '接口调用/其他'}`,
        `接口: ${maskBaseUrl(s.接口.地址) || '(未填)'} / 模型: ${s.接口.模型 || '(未选)'} / 最大token: ${s.接口.最大token}`,
        `错误: ${msg}`,
        `用时: ${Math.max(0, Math.round((Date.now() - 开始时刻) / 1000))}s`,
        ...(stack ? ['堆栈:', stack] : []),
      ].join('\n'),
    });
    const st = 记推进失败(msg);
    toastError(`剧情导演推进失败(连败 ${st.连败次数}/${熔断阈值}${st.自动暂停 ? ', 已自动暂停自动接管(面板可恢复)' : ''}): ${msg}`, '剧情导演推进失败');
  } finally {
    isUpdating = false;
    updatingStore.stop();
    if (pendingRetry) {
      pendingRetry = false;
      if (getSettings().启用导演 && !已换聊天(发起聊天)) {
        补推定时器 = 安排补推({
          发起聊天, 已换聊天, 延迟: RETRY_DELAY_MS, 排程: (fn, ms) => setTimeout(fn, ms),
          执行: () => {
            补推定时器 = null;
            if (!getSettings().启用导演) { console.info('[剧情导演] 补推跳过: 排程后总开关已关闭'); return; }
            updateDirector(false, '补推(推进期间来了新回复)').catch(e => console.error('[剧情导演] 补推失败:', e));
          },
        });
      }
    }
  }
}

export function 安排补推(参数: {
  发起聊天: string | null;
  已换聊天: (发起: string | null) => boolean;
  延迟: number;
  排程: (fn: () => void, ms: number) => any;
  执行: () => void;
}): any {
  return 参数.排程(() => {
    if (参数.已换聊天(参数.发起聊天)) { console.log('[剧情导演] 补推跳过: 排程后已换聊天'); return; }
    参数.执行();
  }, 参数.延迟);
}

function 已换聊天(发起聊天: string | null): boolean {
  if (!发起聊天) return false;
  const now = readChatId();
  return !!now && now !== 发起聊天;
}

export const 取撤销楼层 = (锚点楼层: number, 最新楼: number): number => (锚点楼层 < 0 || 最新楼 < 0 ? -1 : 锚点楼层 >= 最新楼 ? 锚点楼层 : -1);

export async function 重新推进(): Promise<void> {
  const settings = getSettings();
  if (!settings.启用导演) { toastWarning('剧情导演总开关已关闭，请先开启后再推进', '剧情导演'); return; }
  if (isUpdating) { toastWarning('剧情导演正在推进中，请稍候', '剧情导演'); return; }
  const diag = 诊断接口配置(settings.接口);
  if (!diag.可用) { toastError(`剧情导演: ${diag.提示}`, '剧情导演·接口未就绪'); return; }
  const data = loadData();
  const 撤 = 取撤销楼层(Number(data.锚点楼层 ?? -1), 最新AI回复楼层(useHost()));
  if (撤 >= 0) discardSnapshotAt(撤);
  else console.info(`[剧情导演] 最新正文还没推过(锚点 #${data.锚点楼层 ?? -1}), 直接推进, 不撤快照`);
  await updateDirector(true);
}
