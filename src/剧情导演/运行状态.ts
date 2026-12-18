import { klona } from 'klona';
import { useHost } from './host';
import type { 导演记忆条 } from './schema';
import { toastError } from './toast';
import { 规范化书纲覆盖, 空书纲覆盖, type 书纲覆盖 } from './书纲';

export const STORAGE_KEY = '剧情导演';
export const 内置记忆存储键 = '剧情导演_内置记忆';
export const 历史档案池键 = '剧情导演_历史档案池';
export const 书纲覆盖键 = '剧情导演_书纲覆盖';
export const 导演纸条键 = '剧情导演_玩家纸条';
export const DATA_VERSION = 1;
export const 熔断阈值 = 3;
export const 熔断冷却毫秒 = 10 * 60 * 1000;

export interface 离线状态 { 连败次数: number; 最后失败原因: string; 最后失败时间: number; 自动暂停: boolean; }
export interface ChatMeta { 版本: number; 快照楼层: number[]; 清空层: number; 已剧终: boolean; 离线: 离线状态; }
export interface 玩家纸条 { 内容: string; 剩余轮数: number; 暂缓轮数: number; }

export const 熔断可放行 = (离线: 离线状态, 现在 = Date.now()): boolean => !离线?.自动暂停 || (Number(离线.最后失败时间) || 0) <= 0 || 现在 - (Number(离线.最后失败时间) || 0) >= 熔断冷却毫秒;
export const empty离线 = (): 离线状态 => ({ 连败次数: 0, 最后失败原因: '', 最后失败时间: 0, 自动暂停: false });
export const emptyMeta = (): ChatMeta => ({ 版本: DATA_VERSION, 快照楼层: [], 清空层: 0, 已剧终: false, 离线: empty离线() });
export const 空玩家纸条 = (): 玩家纸条 => ({ 内容: '', 剩余轮数: 0, 暂缓轮数: 0 });

const 解析离线 = (raw: any): 离线状态 => (!raw || typeof raw !== 'object' ? empty离线() : {
  连败次数: Math.max(0, Number(raw.连败次数) || 0), 最后失败原因: String(raw.最后失败原因 ?? ''),
  最后失败时间: Number(raw.最后失败时间) || 0, 自动暂停: !!raw.自动暂停,
});

const 读聊天键 = <T>(键: string, 解析: (raw: any) => T, 兜底: () => T): T => { try { return 解析(useHost().vars.get({ type: 'chat' })?.[键]); } catch { return 兜底(); } };

function 写聊天键(键: string, 值: unknown, 删除条件: boolean, 失败日志: string, 弹错前缀?: string): boolean {
  try {
    useHost().vars.update(variables => { if (删除条件) delete variables[键]; else variables[键] = klona(值); return variables; }, { type: 'chat' });
    return true;
  } catch (error) {
    console.warn(`[剧情导演] ${失败日志}:`, error);
    if (弹错前缀) toastError(`剧情导演: ${弹错前缀} ${error instanceof Error ? error.message : String(error)}`, '剧情导演');
    return false;
  }
}

function 更新Meta字段<T>(改: (meta: ChatMeta) => { 保存: boolean; 返回: T }, 失败日志: string, 兜底: T): T {
  try {
    const meta = loadMeta(), { 保存, 返回 } = 改(meta);
    if (保存) saveMeta(meta);
    return 返回;
  } catch (error) { console.warn(`[剧情导演] ${失败日志}:`, error); return 兜底; }
}

export function saveMeta(meta: ChatMeta, 选项?: { 同步内置记忆?: 导演记忆条[] | null; 合并历史档案池?: Record<string, unknown> | null }): boolean {
  try {
    useHost().vars.update(variables => {
      variables[STORAGE_KEY] = klona(meta);
      if (选项 && '同步内置记忆' in 选项) {
        const 列 = Array.isArray(选项.同步内置记忆) ? 规范化内置记忆列表(选项.同步内置记忆) : [];
        if (列.length) variables[内置记忆存储键] = klona(列); else delete variables[内置记忆存储键];
      }
      if (选项 && '合并历史档案池' in 选项) {
        if (选项.合并历史档案池 === null) delete variables[历史档案池键];
        else if (选项.合并历史档案池 && Object.keys(选项.合并历史档案池).length) {
          const 旧 = variables?.[历史档案池键]?.条目;
          variables[历史档案池键] = { 版本: 1, 条目: { ...(旧 && typeof 旧 === 'object' && !Array.isArray(旧) ? 旧 : {}), ...klona(选项.合并历史档案池) } };
        }
      }
      return variables;
    }, { type: 'chat' });
    return true;
  } catch (error) {
    console.error('[剧情导演] 保存元数据失败:', error);
    toastError(`剧情导演: 保存元数据失败 ${error instanceof Error ? error.message : String(error)}`, '剧情导演');
    return false;
  }
}

export const 读历史档案池 = (): Record<string, unknown> =>
  读聊天键(历史档案池键, raw => (raw?.条目 && typeof raw.条目 === 'object' && !Array.isArray(raw.条目) ? raw.条目 : {}), () => ({}));

const 合法显著度集 = new Set(['milestone', 'high', 'normal', 'low'] as const);
const 去重短标签 = (raw: unknown): string[] => (Array.isArray(raw) ? [...new Set(raw.map(v => String(v ?? '').trim()).filter(Boolean))].slice(0, 5) : []);

export function 规范化内置记忆列表(raw: unknown): 导演记忆条[] {
  if (!Array.isArray(raw)) return [];
  const out: 导演记忆条[] = [];
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const 编码 = String((x as any).编码 ?? '').trim().toUpperCase(), 概览 = String((x as any).概览 ?? '').trim(), 事实卡 = String((x as any).事实卡 ?? '').trim();
    if (!编码 || (!概览 && !事实卡)) continue;
    const 起始楼层 = Math.max(0, Number((x as any).起始楼层) || 0), 结束楼层 = Math.max(起始楼层, Number((x as any).结束楼层) || 0);
    const 角色 = Array.isArray((x as any).涉及角色) ? (x as any).涉及角色.map((r: unknown) => String(r ?? '').trim()).filter(Boolean) : [];
    const 概念 = 去重短标签((x as any).概念), 钩子 = 去重短标签((x as any).钩子);
    const 显 = String((x as any).显著度 ?? '').trim().toLowerCase();
    const 显著度 = 合法显著度集.has(显 as any) ? (显 as 导演记忆条['显著度']) : undefined;
    out.push({ 编码, 起始楼层, 结束楼层, 时间跨度: String((x as any).时间跨度 ?? '').trim(), 概览, 事实卡, ...(角色.length ? { 涉及角色: 角色 } : {}), ...(概念.length ? { 概念 } : {}), ...(钩子.length ? { 钩子 } : {}), ...(显著度 ? { 显著度 } : {}) });
  }
  return out;
}

export function 内置记忆等价(a: 导演记忆条[] | undefined, b: 导演记忆条[] | undefined): boolean {
  const la = Array.isArray(a) ? a : [], lb = Array.isArray(b) ? b : [];
  const 串 = (arr?: string[]) => arr?.join('\u0001') ?? '';
  return la.length === lb.length && la.every((x, i) =>
    x.编码 === lb[i].编码 && x.起始楼层 === lb[i].起始楼层 && x.结束楼层 === lb[i].结束楼层 &&
    x.时间跨度 === lb[i].时间跨度 && x.概览 === lb[i].概览 && x.事实卡 === lb[i].事实卡 &&
    串(x.涉及角色) === 串(lb[i].涉及角色) && 串(x.概念) === 串(lb[i].概念) && 串(x.钩子) === 串(lb[i].钩子) &&
    (x.显著度 ?? '') === (lb[i].显著度 ?? ''));
}

export const 读聊天内置记忆 = (): 导演记忆条[] => 读聊天键(内置记忆存储键, 规范化内置记忆列表, () => []);

export function 写聊天内置记忆(记忆们: 导演记忆条[] | undefined): boolean {
  const 规范 = 规范化内置记忆列表(记忆们);
  try {
    if (内置记忆等价(读聊天内置记忆(), 规范)) return true;
    useHost().vars.update(variables => { if (规范.length) variables[内置记忆存储键] = klona(规范); else delete variables[内置记忆存储键]; return variables; }, { type: 'chat' });
    return true;
  } catch (error) { console.error('[剧情导演] 保存内置记忆失败:', error); return false; }
}

export function 裁剪聊天内置记忆(最大楼层: number, 清空层 = 0): boolean {
  const 限 = Number.isFinite(最大楼层) ? Math.max(0, Math.floor(最大楼层)) : -1;
  if (限 < 0) return false;
  const 现有 = 读聊天内置记忆();
  if (!现有.length) return true;
  const 下限 = Math.max(0, Number(清空层) || 0);
  const 保留 = 现有.filter(条 => 条.结束楼层 <= 限 && (下限 <= 0 || 条.结束楼层 > 下限));
  return 保留.length === 现有.length ? true : 写聊天内置记忆(保留);
}

export const loadMeta = (): ChatMeta => 读聊天键(STORAGE_KEY, raw => (!raw || typeof raw !== 'object' ? emptyMeta() : {
  版本: DATA_VERSION,
  快照楼层: Array.isArray(raw.快照楼层) ? raw.快照楼层.filter((floor: unknown) => typeof floor === 'number' && Number.isFinite(floor)) : [],
  清空层: typeof raw.清空层 === 'number' ? raw.清空层 : 0, 已剧终: !!raw.已剧终, 离线: 解析离线(raw.离线),
}), emptyMeta);

export const 读离线状态 = (): 离线状态 => { try { return loadMeta().离线; } catch { return empty离线(); } };

export const 记推进失败 = (原因: string): 离线状态 => 更新Meta字段(meta => {
  const 连败次数 = Math.max(0, Number(meta.离线?.连败次数) || 0) + 1;
  meta.离线 = { 连败次数, 最后失败原因: String(原因 ?? ''), 最后失败时间: Date.now(), 自动暂停: 连败次数 >= 熔断阈值 };
  return { 保存: true, 返回: meta.离线 };
}, '记录推进失败失败', empty离线());

export const 清推进失败 = (): 离线状态 => 更新Meta字段(meta => {
  const 之前 = meta.离线;
  if (之前.连败次数 === 0 && !之前.最后失败原因 && !之前.自动暂停) return { 保存: false, 返回: 之前 };
  meta.离线 = empty离线();
  return { 保存: true, 返回: meta.离线 };
}, '清除推进失败计数失败', empty离线());

export const 设自动暂停 = (值: boolean): 离线状态 => 更新Meta字段(meta => {
  meta.离线 = 值 ? { 连败次数: Math.max(熔断阈值, Number(meta.离线?.连败次数) || 0), 最后失败原因: String(meta.离线?.最后失败原因 ?? ''), 最后失败时间: Number(meta.离线?.最后失败时间) || Date.now(), 自动暂停: true } : empty离线();
  return { 保存: true, 返回: meta.离线 };
}, '更新自动暂停失败', empty离线());

export const 读书纲覆盖 = (): 书纲覆盖 => 读聊天键(书纲覆盖键, 规范化书纲覆盖, 空书纲覆盖);
export const 写书纲覆盖 = (覆盖: 书纲覆盖): boolean => 写聊天键(书纲覆盖键, 覆盖, false, '保存书纲覆盖失败', '书纲改动没存上');

export function 规范化玩家纸条(raw: any): 玩家纸条 {
  if (!raw || typeof raw !== 'object') return 空玩家纸条();
  const 内容 = String(raw.内容 ?? '').trim();
  const 剩余轮数 = 内容 ? Math.max(0, Math.min(20, Math.round(Number(raw.剩余轮数) || 0))) : 0;
  return { 内容: 剩余轮数 > 0 ? 内容 : '', 剩余轮数, 暂缓轮数: Math.max(0, Math.min(20, Math.round(Number(raw.暂缓轮数) || 0))) };
}

export function 消费玩家纸条(当前: 玩家纸条, 选项: { 扣纸条?: boolean; 扣暂缓?: boolean } = {}): { 下一份: 玩家纸条; 纸条到期: boolean; 暂缓到期: boolean; 有变化: boolean } {
  const 规范 = 规范化玩家纸条(当前);
  let { 剩余轮数, 内容, 暂缓轮数 } = 规范, 纸条到期 = false, 暂缓到期 = false;
  if (选项.扣纸条 !== false && 剩余轮数 > 0 && --剩余轮数 <= 0) { 剩余轮数 = 0; 内容 = ''; 纸条到期 = true; }
  if (选项.扣暂缓 !== false && 暂缓轮数 > 0 && --暂缓轮数 <= 0) { 暂缓轮数 = 0; 暂缓到期 = true; }
  return { 下一份: { 内容, 剩余轮数, 暂缓轮数 }, 纸条到期, 暂缓到期, 有变化: 剩余轮数 !== 规范.剩余轮数 || 内容 !== 规范.内容 || 暂缓轮数 !== 规范.暂缓轮数 };
}

export const 读玩家纸条 = (): 玩家纸条 => 读聊天键(导演纸条键, 规范化玩家纸条, 空玩家纸条);
export function 写玩家纸条(纸条: 玩家纸条): boolean {
  const 规范 = 规范化玩家纸条(纸条);
  return 写聊天键(导演纸条键, 规范, !规范.内容 && 规范.暂缓轮数 <= 0, '保存玩家纸条失败');
}
export const 读已剧终 = (): boolean => { try { return !!loadMeta().已剧终; } catch { return false; } };
export const 写已剧终 = (值: boolean): boolean => 更新Meta字段(meta => ((meta.已剧终 = !!值), { 保存: true, 返回: true }), '写已剧终到 meta 失败', false);
