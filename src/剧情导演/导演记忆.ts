import { parse as parseJson5 } from 'json5';
import { 去信封 } from '../共用/去信封';
import { createTextFilter } from '../共用/楼层标签过滤';
import { chatCompletion } from './api';
import type { Host } from './host';
import type { ApiConfig, EmbeddingApiConfig, Settings, 导演账本, 导演记忆条 } from './schema';
import { 归一引用, type 记忆检索器, type 索引项, type 详细纪要, type 缺失引用, type 检索诊断 } from './记忆检索';
import { 动态目录上限, 近期保底条数, 挑选动态索引目录, 计算早期向量相似度, 后台补算记忆向量, 向量接口已启用, 记忆文本指纹, 创建冷却状态机, 中止请求控制器, type 动态召回查询, type 向量请求器 } from './记忆向量';

export const 索引展示上限 = 动态目录上限;
export const 单次压缩最大条数 = 4;
export const 记忆失败熔断阈值 = 3;
export const 记忆失败冷却毫秒 = 5 * 60 * 1000;
export const 内置记忆列头 = '| 时间跨度 | 楼层范围 | 编剧事实卡 | 涉及角色 | 编码索引 |\n|---|---|---|---|---|';

const 范围文本 = (起: number, 止: number): string => (止 > 起 ? `第${起}~${止}楼` : `第${起}楼`);
const 规串 = (v: unknown) => String(v ?? '').trim();
const 去重角色 = (原始: unknown): string[] => (Array.isArray(原始) ? [...new Set(原始.map(规串).filter(Boolean))] : []);
const 去重短标签 = (原始: unknown, 上限 = 5): string[] => (Array.isArray(原始) ? [...new Set(原始.map(规串).filter(Boolean))].slice(0, 上限) : []);
const 合法显著度集 = new Set(['milestone', 'high', 'normal', 'low'] as const);
const 规显著度 = (原始: unknown): 'milestone' | 'high' | 'normal' | 'low' | undefined => {
  const s = 规串(原始).toLowerCase();
  return 合法显著度集.has(s as any) ? (s as 'milestone' | 'high' | 'normal' | 'low') : undefined;
};
const 记忆排序 = (a: 导演记忆条, b: 导演记忆条) => a.结束楼层 - b.结束楼层 || a.起始楼层 - b.起始楼层 || a.编码.localeCompare(b.编码);
const 已覆盖 = (列: 导演记忆条[], 楼: number) => 列.some(条 => 条.起始楼层 <= 楼 && 楼 <= 条.结束楼层);
const 筛有效楼层 = (列: 待压缩楼层[], 清空层 = 0) => [...列].filter(x => x.楼层 > 清空层 && 规串(x?.正文).length > 0).sort((a, b) => a.楼层 - b.楼层);
const 错误因 = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function 解析记忆接口配置(设置: Settings): ApiConfig {
  const { 接口: 主, 记忆接口: 记 } = 设置;
  if (!记?.独立配置) return { ...主, 温度: 记?.温度 ?? 0.2 };
  const 温 = 记.温度 ?? 0.2;
  return {
    地址: 规串(记.地址) || 主.地址, 密钥: 规串(记.密钥) || 主.密钥, 模型: 规串(记.模型) || 主.模型,
    模型列表: 记.模型列表 ?? [], 流式: !!记.流式, 直连: 记.直连跟随主接口 !== false ? !!主.直连 : (记.直连 ?? true),
    温度: 温, 对账温度: 温, 最大token: Number(记.最大token) > 0 ? Number(记.最大token) : 主.最大token,
  };
}

export function 签发下一个DM编码(已有记忆: 导演记忆条[] = []): string {
  let 最大 = 0;
  for (const 条 of 已有记忆) { const m = /^DM(\d+)$/i.exec(规串(条?.编码)); if (m) 最大 = Math.max(最大, Number(m[1]) || 0); }
  return `DM${String(最大 + 1).padStart(4, '0')}`;
}

export function 合并内置记忆(旧列表: 导演记忆条[] | undefined, 新条们: 导演记忆条[] | undefined, 最大楼层?: number, 清空层?: number): 导演记忆条[] {
  const 有上限 = typeof 最大楼层 === 'number' && Number.isFinite(最大楼层) && 最大楼层 >= 0;
  const 下限 = typeof 清空层 === 'number' && Number.isFinite(清空层) && 清空层 > 0 ? 清空层 : 0;
  const 结果: 导演记忆条[] = [], 范围集 = new Set<string>(), 编码集 = new Set<string>();
  const 纳入 = (源: 导演记忆条 | undefined, 允许重编号: boolean) => {
    if (!源 || typeof 源 !== 'object') return;
    const 起 = Math.max(0, Number(源.起始楼层) || 0), 止 = Math.max(起, Number(源.结束楼层) || 0);
    if ((有上限 && 止 > (最大楼层 as number)) || (下限 > 0 && 止 <= 下限)) return;
    const 概览 = 规串(源.概览), 事实卡 = 规串(源.事实卡);
    if (!概览 && !事实卡) return;
    const 范围键 = `${起}-${止}`;
    if (起 > 0 && 范围集.has(范围键)) return;
    let 编码 = 归一引用(源.编码);
    if (!编码 || (编码集.has(编码) && 允许重编号)) 编码 = 签发下一个DM编码(结果);
    else if (编码集.has(编码)) return;
    const 角色 = 去重角色(源.涉及角色);
    const 概念 = 去重短标签(源.概念, 5);
    const 钩子 = 去重短标签(源.钩子, 5);
    const 显著度 = 规显著度(源.显著度);
    if (起 > 0) 范围集.add(范围键);
    编码集.add(编码);
    结果.push({
      编码, 起始楼层: 起, 结束楼层: 止, 时间跨度: 规串(源.时间跨度) || (起 > 0 ? 范围文本(起, 止) : ''),
      概览: 概览 || 事实卡.slice(0, 70), 事实卡: 事实卡 || 概览,
      ...(角色.length ? { 涉及角色: 角色 } : {}),
      ...(概念.length ? { 概念 } : {}),
      ...(钩子.length ? { 钩子 } : {}),
      ...(显著度 ? { 显著度 } : {}),
    });
  };
  for (const 旧 of 旧列表 ?? []) 纳入(旧, false);
  for (const 新 of 新条们 ?? []) 纳入(新, true);
  return 结果.sort(记忆排序);
}

export interface 内置记忆检索选项 { 查询?: 动态召回查询; 向量接口?: EmbeddingApiConfig; 向量请求器?: 向量请求器; 账本?: 导演账本; signal?: AbortSignal; 报告模式?: (模式: '全量' | '本地BM25' | '向量混合', 早期召回数: number) => void; }

export function 建内置记忆检索器(记忆们: 导演记忆条[] = [], 选项: 内置记忆检索选项 = {}): 记忆检索器 {
  const 规范列表 = 合并内置记忆(记忆们, []), 按编码 = new Map<string, 导演记忆条>(规范列表.map(条 => [归一引用(条.编码), 条]));
  const 清洗 = (s: string) => String(s ?? '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').trim();
  const 构诊断 = (目录列表: 导演记忆条[], 标签 = '导演内置记忆'): 检索诊断 => ({
    扫描书: ['导演内置记忆'], 索引来源: 目录列表.length ? [标签] : [],
    索引原文长度: 目录列表.reduce((总, 条) => 总 + 条.概览.length + 条.时间跨度.length + 条.编码.length + 12, 0),
    索引条数: 目录列表.length, 看过条目数: 规范列表.length, 歧义引用: [], 无关键词条目: [], 读取失败: [],
  });
  return {
    async 读当前索引() {
      let 目录列表 = 规范列表, 模式: '全量' | '本地BM25' | '向量混合' = '全量', 早期召回数 = 0;
      if (规范列表.length > 索引展示上限) {
        const 早期池 = 规范列表.slice(0, Math.max(0, 规范列表.length - 近期保底条数));
        const 向量分 = 选项.向量接口?.启用 && 选项.查询?.查询文本 ? await 计算早期向量相似度(早期池, 选项.查询.查询文本, 选项.向量接口, { 请求器: 选项.向量请求器, signal: 选项.signal }) : undefined;
        ({ 目录: 目录列表, 模式, 早期召回数 } = 挑选动态索引目录(规范列表, 选项.查询, { 上限: 索引展示上限, 近期保底: 近期保底条数, 向量分, 账本: 选项.账本 }));
      }
      选项.报告模式?.(模式, 早期召回数);
      const 来源标签 = 模式 === '向量混合' ? '导演内置记忆·向量混合' : 模式 === '本地BM25' ? '导演内置记忆·动态BM25' : '导演内置记忆';
      const 索引: 索引项[] = 目录列表.map(条 => ({ 记忆引用: 条.编码, 时间跨度: 条.时间跨度 || `第${条.起始楼层}~${条.结束楼层}楼`, 概览: 条.概览 }));
      return { 索引, 诊断: 构诊断(目录列表, 来源标签) };
    },
    async 按引用读取(引用们: string[]) {
      const 已找到: 详细纪要[] = [], 缺失: 缺失引用[] = [], 重复: string[] = [], 见过 = new Set<string>();
      for (const 原始 of 引用们) {
        const ref = 归一引用(原始);
        if (!ref) continue;
        if (见过.has(ref)) { 重复.push(ref); continue; }
        见过.add(ref);
        const 命中 = 按编码.get(ref);
        if (!命中) { 缺失.push({ 引用: ref, 原因: `导演内置记忆中未找到 ${ref}` }); continue; }
        const 楼层段 = 命中.结束楼层 > 命中.起始楼层 ? `#${命中.起始楼层}~#${命中.结束楼层}` : `#${命中.起始楼层}`;
        已找到.push({ 记忆引用: 命中.编码, 书名: '导演内置记忆', 条目名: `导演记忆-${命中.编码}`, 关键词: [命中.编码], 列头: 内置记忆列头, 正文: `| ${清洗(命中.时间跨度)} | ${楼层段} | ${清洗(命中.事实卡)} | ${清洗((命中.涉及角色 ?? []).join('、') || '—')} | ${命中.编码} |` });
      }
      return { 已找到, 缺失, 重复, 诊断: 构诊断(规范列表) };
    },
  };
}

export interface 楼层指纹 { 楼层: number; 指纹: string; }
export const 文本指纹 = 记忆文本指纹;
export const 计算批次指纹 = (楼层们: 待压缩楼层[]): 楼层指纹[] => 楼层们.map(项 => ({ 楼层: 项.楼层, 指纹: 文本指纹(项.正文) }));

export function 核验批次指纹未变(host: Pick<Host, 'chat'>, 设置: Settings, 原指纹: 楼层指纹[]): boolean {
  if (!原指纹.length) return false;
  const filter = createTextFilter(设置.标签);
  for (const 项 of 原指纹) {
    let msgs: any[];
    try { msgs = host.chat.messages(项.楼层); } catch { return false; }
    const m = msgs?.[0];
    if (!m || m.role !== 'assistant' || m.is_hidden || 文本指纹(filter(m.message).trim()) !== 项.指纹) return false;
  }
  return true;
}

export interface 待压缩楼层 { 楼层: number; 用户输入?: string; 正文: string; }
export interface 待压缩批次 { 楼层们: 待压缩楼层[]; 起始楼层: number; 结束楼层: number; 编码: string; }

export function 计算待压缩批次(ai楼层们: 待压缩楼层[], 已有记忆: 导演记忆条[] | undefined, 参数: { 直读窗口数: number; 批大小: number; 清空层?: number }): 待压缩批次 | null {
  const 窗口 = Math.max(1, Math.round(参数.直读窗口数 || 3)), 批大小 = Math.max(1, Math.round(参数.批大小 || 2)), 清空层 = Math.max(0, Number(参数.清空层) || 0);
  const 有效楼层 = 筛有效楼层(ai楼层们, 清空层);
  if (有效楼层.length <= 窗口) return null;
  const 已有 = 已有记忆 ?? [], 连续未覆盖段们: 待压缩楼层[][] = [];
  let 当前段: 待压缩楼层[] = [];
  for (const 楼 of 有效楼层.slice(0, 有效楼层.length - 窗口)) {
    if (已覆盖(已有, 楼.楼层)) { if (当前段.length) { 连续未覆盖段们.push(当前段); 当前段 = []; } }
    else 当前段.push(楼);
  }
  if (当前段.length) 连续未覆盖段们.push(当前段);
  const 命中段 = 连续未覆盖段们.find(段 => 段.length >= 批大小);
  if (!命中段) return null;
  const 选中 = 命中段.slice(0, Math.max(批大小, 单次压缩最大条数));
  return { 楼层们: 选中, 起始楼层: 选中[0].楼层, 结束楼层: 选中[选中.length - 1].楼层, 编码: 签发下一个DM编码(已有记忆) };
}

export function 构造记忆压缩提示词(批次: 待压缩批次, 上下文: { 当前时间文本?: string; 主角名?: string } = {}): { role: 'system' | 'user'; content: string }[] {
  const 片段文本 = 批次.楼层们.map(项 => `【AI 正文第 #${项.楼层} 楼】\n${项.用户输入 ? `玩家行动：${项.用户输入}\n` : ''}正文：\n${项.正文}`).join('\n\n---\n\n');
  const system = `你是「剧情导演」的专用编剧速记员。你的输出**只给导演看，绝不给正文主 AI 看**。\n请把给定的若干楼层剧情压缩成一条高密度编剧事实卡，严格只记录正文里真实发生的硬事实，禁止脑补未发生的剧情。\n\n输出要求：只输出一个紧凑的 JSON 对象，不要 markdown 围栏、不要解释文字：\n{\n  "时间跨度": "故事内时间（如 第2天 巳时，无明确时间可写 第${批次.起始楼层}~${批次.结束楼层}楼）",\n  "概览": "50~80字一句高密度概览：谁在何处做了什么关键事、得到什么结果或留下什么悬念",\n  "事实卡": "200~380字编剧专用硬事实（宁可稍详勿失真，省略纯景物与抒情，完整保留：①关键行动、交锋与结果；②立下的承诺/债务/交易/死线；③暴露的破绽/秘密/隐瞒；④所有具体数字、金额物价、物件、人名官职与关键原话；⑤明确指出哪些相关角色当时不在场或不知情）",\n  "涉及角色": ["角色1", "角色2"],\n  "概念": ["伤病救治或事件概念标签(最多3个)"],\n  "钩子": ["未解悬念或承诺关键词(最多3个)"],\n  "显著度": "normal|high|milestone|low"\n}`;
  const user = `${上下文.主角名 ? `主角：${上下文.主角名}\n` : ''}${上下文.当前时间文本 ? `参考故事时间（仅作大致锚点，若正文另有明确时间一律以正文为准）：${上下文.当前时间文本}\n` : ''}待归档楼层范围：第 #${批次.起始楼层} 楼 ~ 第 #${批次.结束楼层} 楼（归档编号 ${批次.编码}）\n\n${片段文本}\n\n请输出紧凑 JSON。`;
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

const 转义串内控制符 = (s: string): string => {
  let out = '', inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) { out += ch; esc = false; }
      else if (ch === '\\') { out += ch; esc = true; }
      else if (ch === '"') { out += ch; inStr = false; }
      else if (ch === '\r') out += '\\r';
      else if (ch === '\n') out += '\\n';
      else if (ch === '\t') out += '\\t';
      else out += ch;
    } else {
      if (ch === '"') inStr = true;
      out += ch;
    }
  }
  return out;
};
const 尝试解析JSON = (s: string): any => { try { return JSON.parse(s); } catch { try { return parseJson5(s); } catch { return null; } } };

export function 解析记忆压缩结果(rawText: string, 批次: 待压缩批次): 导演记忆条 | null {
  const 清理 = 去信封(String(rawText ?? '')).trim();
  if (!清理) return null;
  const 起点 = 清理.indexOf('{'), 终点 = 清理.lastIndexOf('}');
  const 候选串 = 起点 >= 0 && 终点 > 起点 ? 清理.slice(起点, 终点 + 1) : 清理;
  const obj = 尝试解析JSON(候选串) ?? 尝试解析JSON(转义串内控制符(候选串));
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const 概览 = 规串(obj.概览 ?? obj.摘要 ?? obj.概要 ?? obj.summary), 事实卡 = 规串(obj.事实卡 ?? obj.详情 ?? obj.纪要 ?? obj.事实 ?? obj.details ?? obj.facts);
  if (!概览 && !事实卡) return null;
  const 涉及角色 = 去重角色(obj.涉及角色 ?? obj.角色 ?? obj.characters);
  const 概念 = 去重短标签(obj.概念 ?? obj.concepts, 5);
  const 钩子 = 去重短标签(obj.钩子 ?? obj.hooks, 5);
  const 显著度 = 规显著度(obj.显著度 ?? obj.importance);
  return {
    编码: 批次.编码, 起始楼层: 批次.起始楼层, 结束楼层: 批次.结束楼层,
    时间跨度: 规串(obj.时间跨度 ?? obj.时间 ?? obj.time) || 范围文本(批次.起始楼层, 批次.结束楼层),
    概览: 概览 || 事实卡.slice(0, 75), 事实卡: 事实卡 || 概览,
    ...(涉及角色.length ? { 涉及角色 } : {}),
    ...(概念.length ? { 概念 } : {}),
    ...(钩子.length ? { 钩子 } : {}),
    ...(显著度 ? { 显著度 } : {}),
  };
}

export interface 记忆运行状态 { 压缩中: boolean; 连续失败次数: number; 最近失败原因: string; 冷却至: number; }
const 记忆冷却 = 创建冷却状态机(记忆失败熔断阈值, 记忆失败冷却毫秒);
let 异步压缩进行中 = false, 手动补压进行中 = false;
let 当前压缩控制器: AbortController | null = null, 手动补压控制器: AbortController | null = null;
const 待合并记忆池 = new Map<string, 导演记忆条[]>();

export const 读记忆运行状态 = (): 记忆运行状态 => { const s = 记忆冷却.读状态(); return { 压缩中: 异步压缩进行中, 连续失败次数: s.连续失败, 最近失败原因: s.最后错误, 冷却至: s.冷却至 }; };
export const 记忆在冷却中 = (现在 = Date.now()): boolean => 记忆冷却.在冷却中(现在);
export const 记记忆压缩失败 = (原因: string, 现在 = Date.now()): 记忆运行状态 => (记忆冷却.记失败(原因, 现在), 读记忆运行状态());
export const 重置记忆失败状态 = (): void => { 记忆冷却.清零(); };
export const 记忆压缩中 = (): boolean => 异步压缩进行中;
export function 中止内置记忆压缩(原因 = '楼层或聊天已变更'): void {
  当前压缩控制器 = 中止请求控制器(当前压缩控制器, `[剧情导演·内置记忆] 已中止在途后台压缩（${原因}）`);
  手动补压控制器 = 中止请求控制器(手动补压控制器, `[剧情导演·内置记忆] 已中止手动历史补压（${原因}）`);
}

const 写待合并池 = (键: string, 列表: 导演记忆条[]) => (列表.length ? 待合并记忆池.set(键, 列表) : 待合并记忆池.delete(键));
export const 入队待合并内置记忆 = (chatId: string, 条: 导演记忆条): void => { const 键 = 规串(chatId); if (键) 待合并记忆池.set(键, 合并内置记忆(待合并记忆池.get(键) ?? [], [条])); };
export const 读取待合并内置记忆 = (chatId: string, 最大楼层?: number, 清空层?: number): 导演记忆条[] => { const 列 = 待合并记忆池.get(规串(chatId)); return 列?.length ? 合并内置记忆(列, [], 最大楼层, 清空层) : []; };
export function 移除已合并内置记忆(chatId: string, 已落盘列表: 导演记忆条[]): void {
  const 键 = 规串(chatId), 列 = 键 ? 待合并记忆池.get(键) : undefined;
  if (!列?.length) return;
  const 已落范围 = new Set(已落盘列表.map(x => `${x.起始楼层}-${x.结束楼层}`));
  写待合并池(键, 列.filter(x => !已落范围.has(`${x.起始楼层}-${x.结束楼层}`)));
}
export function 裁剪待合并内置记忆(chatId: string, 最大保留楼层: number): void {
  const 键 = 规串(chatId), 列 = 键 && Number.isFinite(最大保留楼层) ? 待合并记忆池.get(键) : undefined;
  if (列?.length) 写待合并池(键, 列.filter(x => x.结束楼层 <= Math.floor(最大保留楼层)));
}
export function 清空待合并内置记忆(chatId?: string): void { 中止内置记忆压缩('清空账本'); if (chatId) 待合并记忆池.delete(规串(chatId)); else 待合并记忆池.clear(); }

function 收集范围内AI楼层(host: Pick<Host, 'chat'>, 设置: Settings, 读起: number, 最小楼层: number, 最大楼层: number, 含最小: boolean): 待压缩楼层[] {
  const all = host.chat.messages(`${读起}-${最大楼层}`), filter = createTextFilter(设置.标签), out: 待压缩楼层[] = [];
  for (let i = 0; i < all.length; i++) {
    const m = all[i];
    if (!m || m.role !== 'assistant' || m.is_hidden || (含最小 ? m.message_id < 最小楼层 : m.message_id <= 最小楼层) || m.message_id > 最大楼层) continue;
    const 正文 = filter(m.message).trim();
    if (!正文) continue;
    let 用户输入 = '';
    for (let j = i - 1; j >= 0; j--) {
      if (all[j]?.role === 'user' && !all[j]?.is_hidden) { 用户输入 = filter(all[j].message).trim().slice(0, 300); break; }
      if (all[j]?.role === 'assistant') break;
    }
    out.push({ 楼层: m.message_id, ...(用户输入 ? { 用户输入 } : {}), 正文 });
  }
  return out;
}

export const 收集可压缩AI楼层 = (host: Pick<Host, 'chat'>, 设置: Settings, 锚点楼层: number, 清空层: number): 待压缩楼层[] => 收集范围内AI楼层(host, 设置, 0, 清空层, 锚点楼层, false);
export function 收集区间AI楼层(host: Pick<Host, 'chat'>, 设置: Settings, 起始楼层: number, 结束楼层: number): 待压缩楼层[] {
  const 末层 = host.chat.lastMessageId();
  if (末层 < 0) return [];
  const 起 = Math.max(0, Math.min(末层, Math.floor(起始楼层))), 止 = Math.max(起, Math.min(末层, Math.floor(结束楼层)));
  return 收集范围内AI楼层(host, 设置, Math.max(0, 起 - 1), 起, 止, true);
}

type 单批压缩结果 = { 状态: '中止' | '环境失效' | '解析失败' } | { 状态: '成功'; 条: 导演记忆条; 末层: number };

async function 跑单批压缩管线(选项: {
  host: Pick<Host, 'chat'>; 设置: Settings; 规范聊ID: string; 批次: 待压缩批次; 源指纹: 楼层指纹[]; 记忆配置: ApiConfig; signal: AbortSignal;
  标签: string; 当前时间文本?: string; 主角名?: string; 发请求?: (messages: { role: 'system' | 'user'; content: string }[], signal: AbortSignal) => Promise<string>; 校验末层: (末层: number) => boolean;
}): Promise<单批压缩结果> {
  const messages = 构造记忆压缩提示词(选项.批次, { 当前时间文本: 选项.当前时间文本, 主角名: 选项.主角名 });
  const raw = 选项.发请求 ? await 选项.发请求(messages, 选项.signal) : await chatCompletion(messages, { config: 选项.记忆配置, temperature: 选项.记忆配置.温度, max_tokens: 选项.记忆配置.最大token, signal: 选项.signal, 标签: 选项.标签 });
  if (选项.signal.aborted) return { 状态: '中止' };
  const 条 = 解析记忆压缩结果(raw, 选项.批次);
  if (!条) return { 状态: '解析失败' };
  const 此刻聊 = 规串(选项.host.chat.currentChatId()), 此刻末层 = 选项.host.chat.lastMessageId();
  if (!此刻聊 || 此刻聊 !== 选项.规范聊ID || !选项.校验末层(此刻末层) || !核验批次指纹未变(选项.host, 选项.设置, 选项.源指纹)) return { 状态: '环境失效' };
  return { 状态: '成功', 条, 末层: 此刻末层 };
}

export interface 异步压缩输入 {
  host: Pick<Host, 'chat'>; 设置: Settings; chatId: string; 锚点楼层: number; 清空层: number; 已有记忆: 导演记忆条[]; 当前时间文本?: string; 主角名?: string;
  正在推进: () => boolean; 安全落盘: (新条: 导演记忆条) => boolean; 发请求?: (messages: { role: 'system' | 'user'; content: string }[], signal: AbortSignal) => Promise<string>;
}

export async function 触发异步内置记忆压缩(输入: 异步压缩输入): Promise<导演记忆条 | null> {
  const 规范聊ID = 规串(输入.chatId);
  if (异步压缩进行中 || !规范聊ID) return null;
  if (记忆在冷却中()) { console.warn(`[剧情导演·内置记忆] 连续失败 ${记忆冷却.读状态().连续失败} 次处于冷却期，本次跳过`); return null; }
  const { host, 设置, 锚点楼层, 清空层 } = 输入;
  const 批次 = 计算待压缩批次(收集可压缩AI楼层(host, 设置, 锚点楼层, 清空层), 输入.已有记忆, { 直读窗口数: 设置.导演.读取最近回复数, 批大小: 设置.导演.记忆压缩批大小, 清空层 });
  if (!批次) return null;
  const 源指纹 = 计算批次指纹(批次.楼层们), 记忆配置 = 解析记忆接口配置(设置), controller = new AbortController();
  当前压缩控制器 = controller; 异步压缩进行中 = true;
  console.info(`[剧情导演·内置记忆] 后台压缩 #${批次.起始楼层}~#${批次.结束楼层} → ${批次.编码}（${记忆配置.模型 || '未选'}）`);
  try {
    const 结 = await 跑单批压缩管线({ host, 设置, 规范聊ID, 批次, 源指纹, 记忆配置, signal: controller.signal, 标签: '剧情导演·内置记忆', 当前时间文本: 输入.当前时间文本, 主角名: 输入.主角名, 发请求: 输入.发请求, 校验末层: 末层 => 末层 >= 0 && 批次.结束楼层 <= 末层 });
    if (结.状态 === '中止') { console.info('[剧情导演·内置记忆] 压缩请求已中止'); return null; }
    if (结.状态 === '解析失败') { const s = 记记忆压缩失败('记忆 AI 返回内容无法解析为合法 JSON'); console.warn(`[剧情导演·内置记忆] JSON 解析失败（连续 ${s.连续失败次数} 次）`); return null; }
    if (结.状态 === '环境失效') { console.info(`[剧情导演·内置记忆] 环境或楼层 #${批次.起始楼层}~#${批次.结束楼层} 已变更，丢弃结果`); return null; }
    if (结.状态 !== '成功') return null;
    重置记忆失败状态();
    const 条 = 结.条;
    if (向量接口已启用(设置)) void 后台补算记忆向量([条], 设置.向量接口);
    if (输入.正在推进()) { 入队待合并内置记忆(规范聊ID, 条); console.info(`[剧情导演·内置记忆] ${条.编码} 已暂存待合并池`); }
    else if (输入.安全落盘(条)) console.info(`[剧情导演·内置记忆] 已归档 ${条.编码}（#${条.起始楼层}~#${条.结束楼层}）`);
    else { 入队待合并内置记忆(规范聊ID, 条); console.warn(`[剧情导演·内置记忆] ${条.编码} 暂未写入快照，已保留待合并池`); }
    return 条;
  } catch (error) {
    if (controller.signal.aborted) { console.info('[剧情导演·内置记忆] 后台压缩已中止'); return null; }
    const 原因 = 错误因(error), s = 记记忆压缩失败(原因);
    console.warn(`[剧情导演·内置记忆] 后台压缩失败（连续 ${s.连续失败次数} 次）:`, 原因);
    return null;
  } finally {
    if (当前压缩控制器 === controller) 当前压缩控制器 = null;
    异步压缩进行中 = false;
  }
}

export const 手动补压是否进行中 = (): boolean => 手动补压进行中;
export function 停止手动补压(): boolean { if (!手动补压控制器) return false; try { 手动补压控制器.abort(); } catch { /* ignore */ } return true; }

export function 规划区间补压批次(ai楼层们: 待压缩楼层[], 已有记忆: 导演记忆条[] | undefined, 参数: { 批大小: number; 覆盖已有?: boolean }): { 待压组: 待压缩楼层[][]; 跳过数: number } {
  const 批大小 = Math.max(1, Math.min(6, Math.round(参数.批大小 || 1))), 已有 = 已有记忆 ?? [], 待选: 待压缩楼层[] = [], 待压组: 待压缩楼层[][] = [];
  let 跳过数 = 0;
  for (const 楼 of 筛有效楼层(ai楼层们)) { if (!参数.覆盖已有 && 已覆盖(已有, 楼.楼层)) 跳过数 += 1; else 待选.push(楼); }
  for (let i = 0; i < 待选.length; i += 批大小) 待压组.push(待选.slice(i, i + 批大小));
  return { 待压组, 跳过数 };
}

export function 合并覆盖区间内置记忆(旧列表: 导演记忆条[] | undefined, 新条: 导演记忆条, 选项: { 覆盖冲突?: boolean; 最大楼层?: number } = {}): 导演记忆条[] {
  const 旧 = 旧列表 ?? [];
  if (!选项.覆盖冲突) return 合并内置记忆(旧, [新条], 选项.最大楼层);
  const 精确匹配 = 旧.find(条 => 条.起始楼层 === 新条.起始楼层 && 条.结束楼层 === 新条.结束楼层);
  return 合并内置记忆(旧.filter(条 => 条.结束楼层 < 新条.起始楼层 || 条.起始楼层 > 新条.结束楼层), [精确匹配 ? { ...新条, 编码: 精确匹配.编码 } : 新条], 选项.最大楼层);
}

export interface 补压进度 { 进行中: boolean; 已完成: number; 总批数: number; 成功数: number; 失败数: number; 跳过数: number; 当前范围: string; 最近编码: string; 已中止: boolean; 状态文本: string; }
export interface 手动补压输入 {
  host: Pick<Host, 'chat'>; 设置: Settings; chatId: string; 起始楼层: number; 结束楼层: number; 覆盖已有?: boolean; 并发数?: number;
  当前时间文本?: string; 主角名?: string; 读当前记忆: () => 导演记忆条[]; 保存记忆: (新全量: 导演记忆条[]) => boolean;
  onProgress?: (进度: 补压进度) => void; 发请求?: (messages: { role: 'system' | 'user'; content: string }[], signal: AbortSignal) => Promise<string>;
}
const 建补压进度 = (状态文本: string, 覆盖: Partial<补压进度> = {}): 补压进度 => ({ 进行中: false, 已完成: 0, 总批数: 0, 成功数: 0, 失败数: 0, 跳过数: 0, 当前范围: '', 最近编码: '', 已中止: false, 状态文本, ...覆盖 });

export async function 手动补压区间内置记忆(输入: 手动补压输入): Promise<补压进度> {
  const 规范聊ID = 规串(输入.chatId);
  if (!规范聊ID) { const 错 = 建补压进度('当前聊天尚未保存（chatId 为空），无法补压记忆'); 输入.onProgress?.(错); return 错; }
  if (手动补压进行中) return 建补压进度('已有补压任务正在进行中', { 进行中: true });
  if (异步压缩进行中) 中止内置记忆压缩('启动手动历史补压');

  const { 待压组, 跳过数 } = 规划区间补压批次(收集区间AI楼层(输入.host, 输入.设置, 输入.起始楼层, 输入.结束楼层), 输入.读当前记忆(), { 批大小: 输入.设置.导演.记忆压缩批大小, 覆盖已有: !!输入.覆盖已有 });
  const 进度 = 建补压进度(
    待压组.length ? `准备补压 ${待压组.length} 批（已跳过 ${跳过数} 层）…` : 跳过数 > 0 ? `所选区间内 ${跳过数} 层 AI 回复均已存在记忆（如需重压请勾选「覆盖区间内已有记忆」）` : '所选楼层区间内没有可压缩的 AI 回复',
    { 进行中: 待压组.length > 0, 总批数: 待压组.length, 跳过数 },
  );
  输入.onProgress?.({ ...进度 });
  if (!待压组.length) return 进度;

  const controller = new AbortController(), 记忆配置 = 解析记忆接口配置(输入.设置), 并发 = Math.max(1, Math.min(6, Math.round(Number(输入.并发数) || 1))), 新增列表: 导演记忆条[] = [];
  手动补压控制器 = controller; 手动补压进行中 = true;
  let 连败 = 0, 下一个索引 = 0;
  const 运行 = { 停止原因: '' as '' | '用户' | '环境' | '熔断' }, 预排已有: 导演记忆条[] = [...输入.读当前记忆()];
  const 计划批次们 = 待压组.map(组 => {
    const 起 = 组[0].楼层, 止 = 组[组.length - 1].楼层, 精确旧 = 输入.覆盖已有 ? 预排已有.find(条 => 条.起始楼层 === 起 && 条.结束楼层 === 止) : undefined;
    const 编码 = 精确旧 ? 精确旧.编码 : 签发下一个DM编码(预排已有);
    if (!精确旧) 预排已有.push({ 编码, 起始楼层: 起, 结束楼层: 止, 时间跨度: '', 概览: '占位', 事实卡: '占位' });
    return { 批次: { 楼层们: 组, 起始楼层: 起, 结束楼层: 止, 编码 }, 范围文: 止 > 起 ? `#${起}~#${止}` : `#${起}`, 源指纹: 计算批次指纹(组) };
  });
  const 并发前缀 = 并发 > 1 ? `并发×${并发} ` : '';
  const 跑工作协程 = async () => {
    while (true) {
      if (controller.signal.aborted) { 运行.停止原因 ||= '用户'; break; }
      const idx = 下一个索引++;
      if (idx >= 计划批次们.length) break;
      const 此刻聊 = 规串(输入.host.chat.currentChatId());
      if (!此刻聊 || 此刻聊 !== 规范聊ID) { 运行.停止原因 = '环境'; controller.abort(); break; }
      const { 批次, 范围文, 源指纹 } = 计划批次们[idx];
      进度.当前范围 = 范围文;
      进度.状态文本 = `${并发前缀}正在补压 ${范围文}（已完成 ${进度.已完成}/${进度.总批数} 批）…`;
      输入.onProgress?.({ ...进度 });
      try {
        const 结 = await 跑单批压缩管线({ host: 输入.host, 设置: 输入.设置, 规范聊ID, 批次, 源指纹, 记忆配置, signal: controller.signal, 标签: '剧情导演·历史补压', 当前时间文本: 输入.当前时间文本, 主角名: 输入.主角名, 发请求: 输入.发请求, 校验末层: 末层 => 末层 >= 批次.结束楼层 });
        if (结.状态 === '中止') { 运行.停止原因 ||= '用户'; break; }
        if (结.状态 === '环境失效') { 运行.停止原因 = '环境'; controller.abort(); break; }
        if (结.状态 === '解析失败') { 连败 += 1; 进度.失败数 += 1; 记记忆压缩失败(`补压 ${范围文} 返回非合法 JSON`); }
        else if (结.状态 === '成功') {
          if (输入.保存记忆(合并覆盖区间内置记忆(输入.读当前记忆(), 结.条, { 覆盖冲突: !!输入.覆盖已有, 最大楼层: 结.末层 }))) { 连败 = 0; 重置记忆失败状态(); 进度.成功数 += 1; 进度.最近编码 = 结.条.编码; 新增列表.push(结.条); }
          else { 连败 += 1; 进度.失败数 += 1; }
        }
      } catch (error) {
        if (controller.signal.aborted) { 运行.停止原因 ||= '用户'; break; }
        连败 += 1; 进度.失败数 += 1;
        const 原因 = 错误因(error);
        记记忆压缩失败(`补压 ${范围文}: ${原因}`);
        console.warn(`[剧情导演·历史补压] ${范围文} 失败:`, 原因);
      }
      进度.已完成 += 1;
      if (连败 >= 记忆失败熔断阈值) { 运行.停止原因 = '熔断'; controller.abort(); break; }
      进度.状态文本 = `${并发前缀}正在补压（已完成 ${进度.已完成}/${进度.总批数} 批${进度.最近编码 ? `，最近 ${进度.最近编码}` : ''}）…`;
      输入.onProgress?.({ ...进度 });
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(并发, 计划批次们.length) }, () => 跑工作协程()));
    if (运行.停止原因 === '熔断') 进度.状态文本 = `连续失败 ${连败} 次已自动停止（已保存 ${进度.成功数}/${进度.总批数} 批，请检查记忆接口）`;
    else if (运行.停止原因 === '环境') { 进度.已中止 = true; 进度.状态文本 = `楼层或聊天已变更，停止补压（已保存 ${进度.成功数}/${进度.总批数} 批）`; }
    else if (运行.停止原因 === '用户' || controller.signal.aborted) { 进度.已中止 = true; 进度.状态文本 = `已停止补压（已保存 ${进度.成功数}/${进度.总批数} 批）`; }
    else 进度.状态文本 = 进度.失败数 > 0 ? `补压结束：成功 ${进度.成功数} 批，失败 ${进度.失败数} 批，跳过 ${进度.跳过数} 层` : `补压完成：共新增/更新 ${进度.成功数} 条记忆（跳过 ${进度.跳过数} 层）`;
    if (新增列表.length && 向量接口已启用(输入.设置)) void 后台补算记忆向量(新增列表, 输入.设置.向量接口, { 放宽上限: true });
  } finally {
    if (手动补压控制器 === controller) 手动补压控制器 = null;
    手动补压进行中 = false; 进度.进行中 = false;
    输入.onProgress?.({ ...进度 });
  }
  return 进度;
}
