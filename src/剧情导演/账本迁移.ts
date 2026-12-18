import { klona } from 'klona';
import type { 导演账本, 本幕指令, 章回, 弧线, 冲突, 伏笔, 角色命运, 角色定位, 待读项, 记忆审计, 历史档案, 代价记录 } from './schema';
import { 节拍列表, 反转类型列表, 统计键列表, 空统计 } from './schema';
import { 取层, 规范化条目, 是终态 } from './字段表';
import { 空指标, 规范化指标 } from './指标';
import { 规范化命运, 推导角色定位, 规范化两难, 规范化倒计时, 规范化认知错位, 规范化因果债, 规范化隐秘暴露, 规范化诱惑交易, 规范化局势退路, 规范化势位与威望, 空历史档案 } from './账本数据';
import { 规范化知情核对 } from './引擎规则';
import { 规范化书纲 } from './书纲';
import { DATA_VERSION } from './运行状态';

export interface 账本字段行 {
  键: keyof 导演账本 & string;
  存: (账本: 导演账本) => any;
  读回: (快照: Record<string, any>, 已填: 导演账本) => any;
  进引擎?: boolean | ((账本: 导演账本) => boolean);
  引擎键?: string;
  引擎值?: (账本: 导演账本) => any;
}

export function 引擎可见伏笔(账本: 导演账本): 伏笔[] {
  return (账本.伏笔 ?? []).filter(项 => !是终态.伏笔(项));
}

const 引擎命运定位权重: Record<角色定位, number> = { 核心: 0, 配角: 1, 过客: 2 };

export function 引擎可见角色命运(账本: 导演账本): 角色命运[] {
  const 过滤后 = (账本.角色命运 ?? []).filter(项 => {
    const 状态 = String(项?.状态 ?? '');
    if (状态 !== '死亡' && 状态 !== '离开') return true;
    return (项?.未竟计划 ?? []).some(计划 => String(计划 ?? '').trim());
  });
  return 过滤后.sort(
    (a, b) =>
      (引擎命运定位权重[推导角色定位(a, 账本)] ?? 2) -
      (引擎命运定位权重[推导角色定位(b, 账本)] ?? 2),
  );
}

export function 引擎可见张力项<T extends { 建立场?: number; 埋下场?: number; 建立天?: number }>(
  列: T[] | undefined,
  是活跃: (x: T) => boolean,
  最多留终态 = 1,
): T[] {
  const 源 = Array.isArray(列) ? 列 : [];
  const 活跃 = 源.filter(是活跃);
  const 终态 = 源
    .filter(x => !是活跃(x))
    .sort((a, b) => (Number(b.建立场 ?? b.埋下场 ?? b.建立天) || 0) - (Number(a.建立场 ?? a.埋下场 ?? a.建立天) || 0));
  return [...活跃, ...(最多留终态 > 0 ? 终态.slice(0, 最多留终态) : [])];
}

const obj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object';
const arr = (v: unknown): any[] => (Array.isArray(v) ? v.filter(Boolean) : []);
const nonEmpty = (v: unknown): v is any[] => Array.isArray(v) && v.length > 0;
const clone = (v: any) => klona(v ?? null);
const num = (v: unknown, min = -Infinity) => Math.max(min, Number(v) || 0);
const str = (v: unknown, trim = false) => (trim ? String(v ?? '').trim() : String(v ?? ''));
const strArr = (v: unknown, trim = false, keepEmpty = false): string[] =>
  Array.isArray(v) ? v.map(x => str(x, trim)).filter(s => keepEmpty || !!s) : [];
const pick = <T extends string>(v: unknown, list: readonly T[], fb: T): T => (list.includes(v as T) ? (v as T) : fb);

function tensionRow<K extends keyof 导演账本 & string, T extends { 建立场?: number; 埋下场?: number; 建立天?: number }>(
  键: K,
  norm: (x: any) => T | null | undefined,
  active?: (x: T) => boolean,
): 账本字段行 {
  return {
    键,
    存: b => (nonEmpty(b[键]) ? clone(b[键]) : undefined),
    读回: s => {
      if (!nonEmpty(s[键])) return undefined;
      const list = (s[键] as any[]).map(x => norm(x)).filter(Boolean);
      return list.length ? list : undefined;
    },
    进引擎: b => nonEmpty(b[键]),
    ...(active ? { 引擎值: (b: 导演账本) => 引擎可见张力项(b[键] as T[] | undefined, active) } : {}),
  };
}

const boolRow = (键: keyof 导演账本 & string): 账本字段行 => ({ 键, 存: b => !!(b as any)[键], 读回: s => !!s[键], 进引擎: false });
const strRow = (键: keyof 导演账本 & string): 账本字段行 => ({ 键, 存: b => str((b as any)[键]), 读回: s => str(s[键]), 进引擎: b => !!(b as any)[键] });
const listRow = (键: keyof 导演账本 & string, 读回: 账本字段行['读回'], extra: Partial<账本字段行> = {}): 账本字段行 => ({
  键,
  存: b => clone((b as any)[键] ?? []),
  读回,
  ...extra,
});

function normTrim(v: any): { 场: number; 条目: string[] } | undefined {
  return obj(v) && nonEmpty(v.条目) ? { 场: num(v.场, 0), 条目: strArr(v.条目, false, true) } : undefined;
}

function normVerify(v: any, strict = false): 导演账本['上一幕核验'] {
  if (!obj(v)) return null;
  const okSrc = strict ? ['明确', '缺省', '证据'].includes(v.核验来源) : !!v.核验来源;
  const ev = str(v.被阻止证据, true);
  return {
    已执行: !!v.已执行,
    ...(v.被改变 ? { 被改变: true } : {}),
    ...(okSrc ? { 核验来源: v.核验来源 } : {}),
    说明: str(v.说明),
    顶回冲突: str(v.顶回冲突),
    ...(ev ? { 被阻止证据: ev } : {}),
  };
}

function normCooldown(raw: Record<string, unknown>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    const n = Number(v);
    if (str(k, true) && Number.isFinite(n) && n > 0) out[k] = n;
  }
  return out;
}

function normStats(src: Record<string, unknown>, keepAll: boolean): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const 键 of 统计键列表) {
    if (!keepAll && !(键 in src)) continue;
    const v = src[键];
    out[键] = typeof v === 'string' ? str(v, true) : num(v, 0);
  }
  return out;
}

export const 账本字段表: 账本字段行[] = [
  { 键: '章回', 存: b => clone(b.章回), 读回: s => normChapter(s.章回) },
  listRow('伏笔', (s, d) => {
    const ch = num(d.章回?.章号);
    return arr(s.伏笔).map(x => { const r = 规范化条目<伏笔>(取层('伏笔'), x); return { ...r, 埋设章: Number(r.埋设章) || ch }; });
  }, { 引擎值: b => 引擎可见伏笔(b) }),
  listRow('冲突', s => arr(s.冲突).map(x => 规范化条目<冲突>(取层('冲突'), x))),
  listRow('弧线', s => arr(s.弧线).map(x => 规范化条目<弧线>(取层('弧线'), x))),
  listRow('角色命运', s => arr(s.角色命运).map(x => 规范化命运(x, undefined, undefined, num(s.已分析轮数))).filter(x => !!x.角色ID), {
    引擎值: b => 引擎可见角色命运(b),
    进引擎: b => (b.角色命运 ?? []).length > 0,
  }),
  { 键: '历史档案', 存: b => clone(b.历史档案 ?? 空历史档案()), 读回: s => normArchive(s.历史档案), 进引擎: false },
  {
    键: '内置记忆',
    存: b => (nonEmpty(b.内置记忆) ? clone(b.内置记忆) : undefined),
    读回: s => {
      if (!nonEmpty(s.内置记忆)) return undefined;
      const list = s.内置记忆.filter(obj).map((x: any) => ({
        编码: str(x.编码, true).toUpperCase(), 起始楼层: num(x.起始楼层, 0), 结束楼层: num(x.结束楼层, 0),
        时间跨度: str(x.时间跨度, true), 概览: str(x.概览, true), 事实卡: str(x.事实卡, true),
        ...(nonEmpty(x.涉及角色) ? { 涉及角色: strArr(x.涉及角色, true) } : {}),
        ...(nonEmpty(x.概念) ? { 概念: strArr(x.概念, true) } : {}),
        ...(nonEmpty(x.钩子) ? { 钩子: strArr(x.钩子, true) } : {}),
        ...(['milestone', 'high', 'normal', 'low'].includes(x.显著度) ? { 显著度: x.显著度 } : {}),
      })).filter((x: any) => x.编码 && (x.概览 || x.事实卡));
      return list.length ? list : undefined;
    },
    进引擎: false,
  },
  listRow('待读队列', s => normPending(s.待读队列), { 进引擎: false }),
  { 键: '记忆审计', 存: b => (b.记忆审计 ? clone(b.记忆审计) : null), 读回: s => normAudit(s.记忆审计), 进引擎: false },
  listRow('代价', s => arr(s.代价).filter(obj).map((x: any) => ({
    楼层: num(x.楼层), 章号: num(x.章号), 内容: str(x.内容),
    类型: x.类型 === undefined ? undefined : str(x.类型),
    落点: x.落点 === undefined ? undefined : str(x.落点),
    持久后果ID: x.持久后果ID === undefined ? undefined : str(x.持久后果ID),
    核验: (x.核验 === '已核' ? '已核' : '存疑') as 代价记录['核验'],
  })).filter(x => x.内容 !== ''), { 进引擎: false }),
  { 键: '连胜无代价', 存: b => num(b.连胜无代价), 读回: s => num(s.连胜无代价, 0), 进引擎: false },
  listRow('读者领先', s => arr(s.读者领先).filter(x => obj(x) && str(x.事项, true) !== '').map((x: any) => ({
    事项: str(x.事项, true), 哪些角色还不知道: strArr(x.哪些角色还不知道, true),
    建立幕: num(x.建立幕), 最后更新幕: num(x.最后更新幕) || num(x.建立幕),
  })), { 进引擎: b => (b.读者领先 ?? []).length > 0 }),
  {
    键: '当前节拍',
    存: b => (b.当前节拍 ? { 节拍: b.当前节拍.节拍, 已持续轮: Number(b.当前节拍.已持续轮) || 1 } : null),
    读回: s => (obj(s.当前节拍) && 节拍列表.includes(s.当前节拍.节拍) ? { 节拍: s.当前节拍.节拍, 已持续轮: Math.max(1, Number(s.当前节拍.已持续轮) || 1) } : null),
    进引擎: b => !!b.当前节拍,
  },
  {
    键: '世界时间',
    存: b => ({ 天数: num(b.世界时间?.天数), 文本: str(b.世界时间?.文本) }),
    读回: s => ({ 天数: num(s.世界时间?.天数, 0), 文本: str(s.世界时间?.文本) }),
  },
  { 键: '书纲', 存: b => (b.书纲 ? clone(b.书纲) : null), 读回: s => 规范化书纲(s.书纲) },
  tensionRow('两难困境', 规范化两难, x => x.状态 === '酝酿' || x.状态 === '摊牌'),
  tensionRow('倒计时', 规范化倒计时, x => x.状态 === '进行中'),
  tensionRow('认知错位', 规范化认知错位, x => x.状态 !== '已揭穿'),
  tensionRow('因果债', 规范化因果债, x => x.状态 === '潜伏' || x.状态 === '反噬中'),
  tensionRow('隐秘暴露', 规范化隐秘暴露, x => x.阶段 !== '已曝光'),
  tensionRow('诱惑交易', 规范化诱惑交易, x => x.状态 !== '已赎清' && x.状态 !== '已拒绝' && x.状态 !== '已两清'),
  tensionRow('局势退路', 规范化局势退路, x => x.状态 !== '已断绝'),
  tensionRow('势位与威望', 规范化势位与威望, x => x.状态 !== '失效'),
  listRow('反转记录', s => arr(s.反转记录).filter(x => x && (反转类型列表 as readonly string[]).includes(x.类型)).map(x => ({ 场: num(x.场), 类型: x.类型 })).slice(-20), { 进引擎: false }),
  strRow('续演视角'),
  strRow('当前视角'),
  { 键: '当前指令', 存: b => (b.当前指令 ? clone(b.当前指令) : null), 读回: s => normOrder(s.当前指令), 引擎值: b => 导演可见指令(b.当前指令) },
  {
    键: '张力',
    存: b => clone(b.张力),
    读回: s => obj(s.张力) ? {
      当前: num(s.张力.当前), 距上次高潮楼层: num(s.张力.距上次高潮楼层), 连续低张力: num(s.张力.连续低张力),
      最近节拍: Array.isArray(s.张力.最近节拍) ? s.张力.最近节拍.filter((x: unknown) => 节拍列表.includes(x as any)) : [],
    } : emptyData().张力,
  },
  { 键: '指标', 存: b => clone(b.指标 ?? 空指标()), 读回: (snapshot, data) => 规范化指标(snapshot.指标, data.伏笔), 进引擎: false },
  boolRow('已剧终'),
  boolRow('收官请求'),
  { 键: '下一伏笔编号', 存: b => b.下一伏笔编号, 读回: (s, d) => Math.max(1, Number(s.下一伏笔编号) || ([...d.伏笔, ...(d.历史档案?.伏笔 ?? [])].reduce((m, x) => Math.max(m, x.编号), 0) + 1)), 进引擎: false },
  { 键: '下一指令编号', 存: b => b.下一指令编号, 读回: (s, d) => Math.max(1, Number(s.下一指令编号) || ((d.当前指令?.编号 ?? 0) + 1)), 进引擎: false },
  { 键: '已分析轮数', 存: b => b.已分析轮数, 读回: s => num(s.已分析轮数), 引擎键: '当前场', 引擎值: b => num(b.已分析轮数) },
  { 键: '平静场数', 存: b => b.平静场数 ?? 0, 读回: s => num(s.平静场数, 0), 进引擎: false },
  { 键: '量级裁剪', 存: b => normTrim(b.量级裁剪), 读回: s => normTrim(s.量级裁剪), 进引擎: false },
  { 键: '上一幕核验', 存: b => normVerify(b.上一幕核验, false), 读回: s => normVerify(s.上一幕核验, true), 进引擎: false },
  { 键: '提醒冷却', 存: b => normCooldown(b.提醒冷却 ?? {}), 读回: s => (obj(s.提醒冷却) ? normCooldown(s.提醒冷却) : undefined), 进引擎: false },
  { 键: '终局步', 存: b => Math.min(5, num(b.终局步, 0)), 读回: s => Math.min(5, num(s.终局步, 0)), 进引擎: false },
  boolRow('待决死亡'),
  { 键: '死亡抉择', 存: b => b.死亡抉择, 读回: s => (['视角转移', '世界观内复活', '剧终结算'].includes(s.死亡抉择) ? s.死亡抉择 : ''), 进引擎: b => !!b.死亡抉择 },
  {
    键: '统计',
    存: b => normStats((b.统计 ?? 空统计()) as any, true),
    读回: s => {
      if (!obj(s.统计)) return emptyData().统计;
      const out = normStats(s.统计, false);
      if (!('引擎调用次数' in out)) out.引擎调用次数 = num(s.统计.引擎调用次数);
      if (!('最后调用' in out)) out.最后调用 = num(s.统计.最后调用);
      return out as 导演账本['统计'];
    },
    进引擎: false,
  },
];

export function 快照载荷(账本: 导演账本): Record<string, any> {
  const out: Record<string, any> = {};
  for (const r of 账本字段表) out[r.键] = r.存(账本);
  return out;
}

export function 导演可见指令(指令: 本幕指令 | null | undefined): Record<string, any> | null {
  return 指令 ? { 编号: 指令.编号, 节拍: 指令.节拍, 必演: 指令.必演 ?? null, 生成楼层: 指令.生成楼层, 已跳过: !!指令.已跳过, 核验升级次数: 指令.核验升级次数, 档位: 指令.档位, 红线: 指令.红线 ?? [] } : null;
}

export function 引擎视图(账本: 导演账本): Record<string, any> {
  const out: Record<string, any> = {};
  for (const r of 账本字段表) {
    if (r.进引擎 === false || (typeof r.进引擎 === 'function' && !r.进引擎(账本))) continue;
    out[r.引擎键 ?? r.键] = r.引擎值 ? r.引擎值(账本) : (账本 as any)[r.键];
  }
  return out;
}

export function emptyData(): 导演账本 {
  return {
    版本: DATA_VERSION, 章回: null, 伏笔: [], 冲突: [], 弧线: [], 角色命运: [], 历史档案: 空历史档案(),
    待读队列: [], 记忆审计: null, 当前指令: null, 张力: { 当前: 0, 距上次高潮楼层: 0, 连续低张力: 0, 最近节拍: [] },
    代价: [], 连胜无代价: 0, 世界时间: { 天数: 0, 文本: '' }, 读者领先: [], 当前节拍: null, 书纲: null, 反转记录: [],
    下一伏笔编号: 1, 下一指令编号: 1, 已分析轮数: 0, 平静场数: 0, 上一幕核验: null, 终局步: 0, 已剧终: false,
    收官请求: false, 指标: 空指标(), 待决死亡: false, 死亡抉择: '', 续演视角: '', 当前视角: '',
    统计: { 引擎调用次数: 0, 最后调用: 0 }, 锚点楼层: -1, 处理到楼层: 0, 清空层: 0,
  };
}

function normChapter(raw: any): 章回 | null {
  if (!obj(raw)) return null;
  const r = 规范化条目<章回>(取层('章回'), raw);
  if (!nonEmpty(r.幕纲)) delete r.幕纲;
  if (!Number(r.当前幕号)) delete r.当前幕号;
  if (!Number(r.起始场)) delete r.起始场;
  const mid = (r as any).中点;
  const midText = obj(mid) ? str(mid.内容, true) : '';
  if (!midText) delete (r as any).中点;
  else (r as any).中点 = { 类型: mid.类型 === '假失败' ? '假失败' : '假胜利', 内容: midText, 过了: mid.过了 === true || mid.过了 === 'true' };
  const c = (r as any).契约;
  const duties = obj(c) && Array.isArray(c.义务) ? c.义务.filter(obj) : [];
  const scenes = obj(c) ? num(c.预计场数) : 0;
  if (!obj(c) || (!duties.length && scenes <= 0)) {
    delete (r as any).契约;
  } else {
    (r as any).契约 = {
      预计场数: scenes,
      章调: str(c.章调, true),
      ...(['蓄势', '转折', '收势'].includes(str(c.波形)) ? { 波形: c.波形 } : {}),
      义务: duties.map((d: any) => ({
        维度: pick(str(d.维度), ['伏笔', '命运', '冲突', '两难'] as const, '伏笔'),
        目标引用: str(d.目标引用, true),
        窗口: { 最早层: num(d.窗口?.最早层), 最晚层: num(d.窗口?.最晚层) },
        状态: pick(str(d.状态), ['顺延中', '已达成', '已撤下'] as const, '顺延中'),
        ...(Number(d.窗口开启章) > 0 ? { 窗口开启章: Number(d.窗口开启章) } : {}),
        ...(Number(d.首次入选章) > 0 ? { 首次入选章: Number(d.首次入选章) } : {}),
        ...(Number(d.落空章数) > 0 ? { 落空章数: Number(d.落空章数) } : {}),
      })),
    };
  }
  return r;
}

function normArchive(raw: any): 历史档案 {
  if (!obj(raw)) return 空历史档案();
  const fates = arr(raw.角色命运).map(x => 规范化命运(x)).filter((x: 角色命运) => !!x.角色ID);
  const logs = Array.isArray(raw.归档记录)
    ? raw.归档记录.filter(obj).map((x: any) => ({ 类型: str(x.类型), 名称: str(x.名称), 楼层: num(x.楼层), 原因: str(x.原因) })).slice(-200)
    : [];
  return {
    伏笔: arr(raw.伏笔).map(x => 规范化条目<伏笔>(取层('伏笔'), x)),
    冲突: arr(raw.冲突).map(x => 规范化条目<冲突>(取层('冲突'), x)),
    弧线: arr(raw.弧线).map(x => 规范化条目<弧线>(取层('弧线'), x)),
    章回: arr(raw.章回).map(normChapter).filter((x): x is 章回 => !!x),
    ...(fates.length ? { 角色命运: fates } : {}),
    归档记录: logs,
  };
}

function normPending(raw: any): 待读项[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(obj).map((x: any) => ({
    记忆引用: str(x.记忆引用, true).toUpperCase(), 理由: str(x.理由), 目标: str(x.目标),
    入队楼层: num(x.入队楼层), 已读次数: num(x.已读次数),
  })).filter(x => !!x.记忆引用);
}

function normAudit(raw: any): 记忆审计 | null {
  if (!obj(raw)) return null;
  return {
    楼层: num(raw.楼层), 请求条数: num(raw.请求条数), 读到条数: num(raw.读到条数),
    缺失: strArr(raw.缺失, false, true), 歧义: strArr(raw.歧义, false, true),
    索引外: strArr(raw.索引外, false, true), 扫描书: strArr(raw.扫描书, false, true),
    索引条数: num(raw.索引条数), 纪要字数: num(raw.纪要字数), 失败原因: str(raw.失败原因),
    ...(raw.来源 === 'ACU' || raw.来源 === '内置记忆' || raw.来源 === '无' ? { 来源: raw.来源 } : {}),
    ...(raw.召回模式 === '全量' || raw.召回模式 === '本地BM25' || raw.召回模式 === '向量混合' || raw.召回模式 === '决策精排' ? { 召回模式: raw.召回模式 } : {}),
    时间: num(raw.时间),
    ...(Array.isArray(raw.主AI召回) ? { 主AI召回: strArr(raw.主AI召回, false, true) } : {}),
    ...(typeof raw.预调档条数 === 'number' && Number.isFinite(raw.预调档条数) ? { 预调档条数: num(raw.预调档条数, 0) } : {}),
    ...(typeof raw.决策精排命中 === 'number' && Number.isFinite(raw.决策精排命中) ? { 决策精排命中: num(raw.决策精排命中, 0) } : {}),
  };
}

function normOrder(raw: any): 本幕指令 | null {
  if (!obj(raw)) return null;
  const 文本数组 = strArr;
  const prev = 文本数组(raw.前情);
  const know = 规范化知情核对(raw.知情核对);
  return {
    编号: num(raw.编号), 节拍: 节拍列表.includes(raw.节拍) ? raw.节拍 : '阴影',
    硬性要求: str(raw.硬性要求), ...(文本数组(raw.硬约束).length > 0 ? { 硬约束: 文本数组(raw.硬约束) } : {}),
    伏笔现场: str(raw.伏笔现场), 禁止事项: str(raw.禁止事项),
    生成楼层: num(raw.生成楼层), 核验升级次数: num(raw.核验升级次数), 已跳过: !!raw.已跳过,
    代码调整: strArr(raw.代码调整), 档位: num(raw.档位),
    红线: strArr(raw.红线), 本幕揭示: strArr(raw.本幕揭示), 必须保留: strArr(raw.必须保留),
    ...(Array.isArray(raw.前情) && raw.前情.length ? { 前情: prev } : {}),
    ...(raw.必演 === '无' ? { 必演: '无' } : raw.必演 ? { 必演: raw.必演 } : {}),
    ...(know.length ? { 知情核对: know } : {}),
  };
}

export function sanitizeSnapshot(snapshot: Record<string, any>): 导演账本 {
  const data = emptyData();
  const src = obj(snapshot) ? snapshot : {};
  for (const r of 账本字段表) (data as any)[r.键] = r.读回(src, data);
  return data;
}