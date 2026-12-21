import { useHost } from './host';
import type { 导演账本 } from './schema';
import { getSettings } from './settings';
import { toastError, toastWarning } from './toast';
import { 错误文本 } from './世界书落点';
import { STORAGE_KEY, DATA_VERSION, 历史档案池键, 写玩家纸条, 读玩家纸条, 空玩家纸条, 读聊天内置记忆, 内置记忆等价, 读历史档案池, emptyMeta, loadMeta, saveMeta, 读书纲覆盖, 写书纲覆盖, type ChatMeta } from './运行状态';
import { 清空待合并内置记忆, 合并内置记忆 } from './导演记忆';
import { 取最新有效, type 快照存储, type 快照载荷 as 楼层快照载荷 } from '../共用/楼层快照';
import { emptyData, sanitizeSnapshot, 快照载荷 } from './账本迁移';
import { 叠加覆盖, 空书纲覆盖 } from './书纲';

export { STORAGE_KEY } from './运行状态';
export const SNAPSHOT_LIMIT = 30;
export { emptyData } from './账本迁移';
export { 熔断阈值, empty离线, 读离线状态, 记推进失败, 清推进失败, 设自动暂停, 读已剧终, 写已剧终 } from './运行状态';
export type { 离线状态 } from './运行状态';
export { 请求收官, 落定剧终, 解除剧终 } from './终局';

let 读取降级已提示 = false;
let 读取降级次数 = 0;
let 读降级锁定 = false;

export const 账本读取降级计数 = (): number => 读取降级次数;
export function 重置账本读取降级(): void { 读取降级已提示 = false; 读取降级次数 = 0; 读降级锁定 = false; }

function 提示读取降级(原因: string): void {
  if (读取降级已提示) return;
  读取降级已提示 = true;
  console.warn(`[剧情导演] 账本暂时读不到（${原因}）—— 会自动重试`);
  try { toastWarning('剧情导演: 账本暂时读不到（聊天可能还在加载）—— 会自动重试, 不用手动处理', '剧情导演'); } catch { /* ignore */ }
}

const 删楼层快照 = (floorId: number): void => { try { useHost().vars.del(STORAGE_KEY, { type: 'message', message_id: floorId }); } catch { /* ignore */ } };
const 读楼层快照 = (floorId: number): 楼层快照载荷 | null => { try { const raw = useHost().vars.get({ type: 'message', message_id: floorId })?.[STORAGE_KEY]; return raw && typeof raw === 'object' ? (raw as 楼层快照载荷) : null; } catch { return null; } };
const 读末层安全 = (): number => { try { return useHost().chat.lastMessageId(); } catch { return -1; } };
const 读当前聊天ID = (): string => { try { return String(useHost().chat.currentChatId?.() ?? '').trim(); } catch { return ''; } };
const 楼层存在 = (楼层: number): boolean => { try { return !!useHost().chat.messages(楼层)[0]; } catch { return false; } };

function 清理失效索引(meta: ChatMeta, 已删楼层: number[]): void {
  if (!已删楼层.length) return;
  meta.快照楼层 = meta.快照楼层.filter(楼层 => !已删楼层.includes(楼层));
  if (!saveMeta(meta)) console.error('[剧情导演] 清理失效快照楼层后, meta 没写回去 —— 下次装载会再清理一遍');
}

function 还原楼层账本(rawPayload: Record<string, any>, floorId: number, meta: ChatMeta): 导演账本 {
  const snapshot = 解引用历史档案(rawPayload, 读历史档案池());
  const 清洗后 = sanitizeSnapshot(snapshot);
  const 合并后内置 = 合并内置记忆(读聊天内置记忆(), 清洗后.内置记忆, floorId, meta.清空层);
  const 账: 导演账本 = {
    ...清洗后, ...(合并后内置.length ? { 内置记忆: 合并后内置 } : {}),
    锚点楼层: floorId, 处理到楼层: Number(snapshot.处理到楼层) || 0, 清空层: meta.清空层, 已剧终: !!snapshot.已剧终 || !!meta.已剧终,
  };
  if (!合并后内置.length) delete 账.内置记忆;
  账.书纲 = 叠加覆盖(账.书纲 ?? null, 读书纲覆盖());
  return 账;
}

export function loadData(): 导演账本 {
  try {
    const meta = loadMeta();
    const floors = [...meta.快照楼层].sort((a, b) => a - b);
    try { useHost().chat.lastMessageId(); } catch (error) {
      读取降级次数 += 1;
      console.warn('[剧情导演] 读取当前聊天楼层失败（宿主可能还没就绪）:', 错误文本(error));
    }
    // I-S2: 没有护栏时会误删索引，此处统一交由内核过滤
    const 读结果 = 取最新有效(建快照存储());
    if (读结果.未就绪) {
      读降级锁定 = true;
      读取降级次数 += 1;
      提示读取降级(`${floors.length} 份快照登记着, 但读不到当前聊天楼层`);
      return { ...emptyData(), 清空层: meta.清空层, 已剧终: !!meta.已剧终 };
    }
    读降级锁定 = 读结果.平台状态可疑;
    清理失效索引(meta, 读结果.已删楼层);
    if (读结果.载荷) return 还原楼层账本(读结果.载荷, 读结果.楼层, meta);
    const 当前末层 = 读末层安全();
    const 聊天记忆 = 当前末层 >= 0 ? 合并内置记忆(读聊天内置记忆(), [], 当前末层, meta.清空层) : [];
    const 账: 导演账本 = { ...emptyData(), ...(聊天记忆.length ? { 内置记忆: 聊天记忆 } : {}), 清空层: meta.清空层, 已剧终: !!meta.已剧终 };
    账.书纲 = 叠加覆盖(账.书纲 ?? null, 读书纲覆盖());
    return 账;
  } catch (error) {
    console.warn('[剧情导演] 读取账本失败, 使用空账本:', error);
    return emptyData();
  }
}

/** 读取严格早于 `beforeFloor` 的最新有效账本快照（供同楼层手动重推回读上一楼基线） */
export function 读取楼层之前账本(beforeFloor: number): 导演账本 | null {
  if (!Number.isFinite(beforeFloor)) return null;
  try {
    const meta = loadMeta();
    const 读结果 = 取最新有效(建快照存储(), { 跳过: 楼层 => 楼层 >= beforeFloor });
    if (读结果.未就绪 || !读结果.载荷) return null;
    return 还原楼层账本(读结果.载荷, 读结果.楼层, meta);
  } catch (error) {
    console.warn(`[剧情导演] 读取楼层 #${beforeFloor} 之前账本快照失败:`, error);
    return null;
  }
}

/** 判断指定楼层快照是否由玩家手动编辑写入（手改存档不得被同楼层手动重推回滚） */
export function 楼层快照为手改(floorId: number): boolean {
  return 读楼层快照(floorId)?.写入来源 === '手动';
}

const 建快照存储 = (): 快照存储 => ({
  读索引: () => ({ 快照楼层: [...loadMeta().快照楼层] }),
  写索引: () => false,
  楼层还在: 楼层存在,
  读楼层: 读楼层快照,
  写楼层: () => { throw new Error('[剧情导演] 读路径不该写楼层'); },
  删楼层: 删楼层快照,
  末层: () => useHost().chat.lastMessageId(),
});

type 历史档案池 = Record<string, unknown>;
const 历史档案子键们 = ['伏笔', '冲突', '弧线', '章回', '角色命运', '归档记录'] as const;

function 稳定串(值: unknown): string {
  if (Array.isArray(值)) return `[${值.map(稳定串).join(',')}]`;
  if (值 && typeof 值 === 'object') return `{${Object.keys(值).sort().map(键 => `${JSON.stringify(键)}:${稳定串((值 as Record<string, unknown>)[键])}`).join(',')}}`;
  return JSON.stringify(值 ?? null);
}

function 档案指纹(文本: string): string {
  let h1 = 0x811c9dc5, h2 = 0x9747b28c;
  for (let i = 0; i < 文本.length; i++) {
    const c = 文本.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    h2 = (h2 ^ (h2 >>> 15)) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

function 历史档案入池(档案: Record<string, any> | null | undefined, 池: 历史档案池): { 引用: Record<string, string[]>; 新增: 历史档案池; 有条目: boolean } {
  const 引用: Record<string, string[]> = {}, 新增: 历史档案池 = {};
  let 有条目 = false;
  if (!档案 || typeof 档案 !== 'object') return { 引用, 新增, 有条目 };
  for (const 子键 of 历史档案子键们) {
    const 列表 = Array.isArray(档案[子键]) ? 档案[子键] : [];
    if (!列表.length) continue;
    有条目 = true;
    引用[子键] = 列表.map(条目 => {
      const 串 = 稳定串(条目), 根 = `${子键[0]}_${档案指纹(串)}`;
      let 键 = 根;
      for (let n = 2; ; n++) {
        const 已有 = 键 in 新增 ? 新增[键] : 池[键];
        if (已有 === undefined || 稳定串(已有) === 串) break;
        键 = `${根}-${n}`;
      }
      if (池[键] === undefined && 新增[键] === undefined) 新增[键] = 条目;
      return 键;
    });
  }
  return { 引用, 新增, 有条目 };
}

function 解引用历史档案(snapshot: Record<string, any>, 池: 历史档案池): Record<string, any> {
  const 引用 = snapshot?.历史档案引用;
  if (!引用 || typeof 引用 !== 'object' || Array.isArray(引用)) return snapshot;
  const 还原: Record<string, unknown[]> = {};
  for (const 子键 of 历史档案子键们) {
    还原[子键] = (Array.isArray(引用[子键]) ? 引用[子键] : []).map((键: unknown) => (typeof 键 === 'string' ? 池[键] : undefined)).filter(条目 => 条目 !== undefined);
  }
  return { ...snapshot, 历史档案: 还原 };
}

let 孤儿清理水位: { 聊天: string; 锚点: number } | null = null;

function 清理孤儿快照楼层(anchorFloor: number, retained: number[], 强制全扫 = false): void {
  const retainedSet = new Set(retained);
  let 聊天: string | null = null;
  try { 聊天 = useHost().chat.currentChatId?.() ?? null; } catch { /* ignore */ }
  const 实时末层 = 读末层安全();
  const 同聊 = 孤儿清理水位 !== null && 聊天 !== null && 孤儿清理水位.聊天 === 聊天;
  const 回退到水位前 = 同聊 && (anchorFloor < 孤儿清理水位!.锚点 || (实时末层 >= 0 && 实时末层 < 孤儿清理水位!.锚点));
  if (回退到水位前) 孤儿清理水位 = { 聊天:聊天!, 锚点: 0 };
  const 起始 = !强制全扫 && !回退到水位前 && 同聊 && anchorFloor >= 孤儿清理水位!.锚点 ? Math.max(0, 孤儿清理水位!.锚点) : 0;
  for (let fid = 起始; fid <= anchorFloor; fid++) {
    if (retainedSet.has(fid)) continue;
    try { const fv = useHost().vars.get({ type: 'message', message_id: fid }); if (fv && Object.prototype.hasOwnProperty.call(fv, STORAGE_KEY)) 删楼层快照(fid); } catch { /* ignore */ }
  }
  if (聊天 !== null) 孤儿清理水位 = { 聊天, 锚点: anchorFloor };
}

function buildSnapshotPayload(data: 导演账本, anchorFloor: number, processedFloor: number, 档案池: 历史档案池 = {}, 写入来源?: '推进' | '手动'): { payload: Record<string, any>; 新增档案池: 历史档案池 } | null {
  if (!楼层存在(anchorFloor)) return null;
  const 数据载荷 = 快照载荷(data);
  delete 数据载荷.内置记忆;
  const 入池结果 = 历史档案入池(数据载荷.历史档案, 档案池);
  delete 数据载荷.历史档案;
  return {
    payload: { 版本: DATA_VERSION, 楼层: anchorFloor, 处理到楼层: processedFloor, ...(写入来源 ? { 写入来源 } : {}), ...数据载荷, ...(入池结果.有条目 ? { 历史档案引用: 入池结果.引用 } : {}) },
    新增档案池: 入池结果.新增,
  };
}

function snapshotLimit(): number {
  try { const configured = getSettings().导演.快照保留份数; if (Number.isFinite(configured) && configured >= 1) return Math.min(100, Math.round(configured)); } catch { /* ignore */ }
  return SNAPSHOT_LIMIT;
}

export function writeStateSnapshot(data: 导演账本, anchorFloor: number, processedFloor: number, consumeClearLayer: boolean, metaInput: ChatMeta | null = null, 写入来源?: '推进' | '手动'): boolean {
  const meta = metaInput ?? loadMeta();
  const 构建 = buildSnapshotPayload(data, anchorFloor, processedFloor, 读历史档案池(), 写入来源);
  if (!构建) { console.warn(`[剧情导演] 楼层 #${anchorFloor} 不存在, 无法保存快照`); return false; }
  const { payload, 新增档案池 } = 构建;
  const 原快照楼层 = [...meta.快照楼层], 原有同层快照 = 原快照楼层.includes(anchorFloor), 原清空层 = meta.清空层;
  const 原楼层快照 = 原有同层快照 ? 读楼层快照(anchorFloor) : null;
  try {
    useHost().vars.update(variables => ((variables[STORAGE_KEY] = payload), variables), { type: 'message', message_id: payload.楼层 });
  } catch (error) { console.error(`[剧情导演] 写入楼层快照失败(楼层 #${anchorFloor}):`, error); return false; }

  meta.快照楼层 = [...meta.快照楼层.filter(floor => floor !== anchorFloor), anchorFloor].sort((a, b) => a - b);
  const limit = snapshotLimit(), 待删超限楼层: number[] = [];
  while (meta.快照楼层.length > limit) 待删超限楼层.push(meta.快照楼层.shift() as number);
  if (consumeClearLayer) meta.清空层 = 0;

  const meta有变化 = meta.快照楼层.join(',') !== 原快照楼层.join(',') || meta.清空层 !== 原清空层;
  const 已有记忆 = 读聊天内置记忆(), 待存记忆 = 合并内置记忆(data.内置记忆, 已有记忆, Math.max(anchorFloor, 读末层安全()), meta.清空层);
  const 记忆有变化 = !内置记忆等价(待存记忆, 已有记忆), 档案池有新增 = Object.keys(新增档案池).length > 0;
  if ((meta有变化 || 记忆有变化 || 档案池有新增) && !saveMeta(meta, { ...(记忆有变化 ? { 同步内置记忆: 待存记忆 } : {}), ...(档案池有新增 ? { 合并历史档案池: 新增档案池 } : {}) })) {
    meta.快照楼层 = 原快照楼层; meta.清空层 = 原清空层;
    if (原有同层快照 && 原楼层快照) try { useHost().vars.update(v => ((v[STORAGE_KEY] = 原楼层快照), v), { type: 'message', message_id: anchorFloor }); } catch { /* ignore */ }
    else if (!原有同层快照) 删楼层快照(anchorFloor);
    console.error(`[剧情导演] 快照已写进楼层 #${anchorFloor}, 但索引或内置记忆没登记成功 —— 下次读回会跳过它`);
    return false;
  }
  for (const removed of 待删超限楼层) 删楼层快照(removed);
  if (待删超限楼层.length) {
    const 在用 = new Set<string>();
    for (const fid of meta.快照楼层) {
      const 引用 = 读楼层快照(fid)?.历史档案引用;
      if (引用 && typeof 引用 === 'object') for (const ks of Object.values(引用)) if (Array.isArray(ks)) ks.forEach(k => typeof k === 'string' && 在用.add(k));
    }
    const 池 = 读历史档案池(), 精简: 历史档案池 = {};
    let 有删 = false;
    for (const [k, v] of Object.entries(池)) if (在用.has(k)) 精简[k] = v; else 有删 = true;
    if (有删) try { useHost().vars.update(v => { if (Object.keys(精简).length) v[历史档案池键] = { 版本: 1, 条目: 精简 }; else delete v[历史档案池键]; return v; }, { type: 'chat' }); } catch { /* ignore */ }
  }
  清理孤儿快照楼层(anchorFloor, meta.快照楼层);
  读降级锁定 = false;
  console.info(`[剧情导演] 快照写入楼层 #${anchorFloor} (章回=${payload.章回 ? payload.章回.章号 : '无'}, 伏笔=${payload.伏笔.length}, 冲突=${payload.冲突.length}, 弧线=${payload.弧线.length}, 记忆=${待存记忆.length}条单份, 保留${meta.快照楼层.length}/${limit}份)`);
  return true;
}

export function saveData(data: 导演账本): boolean {
  try {
    const 原锚点 = Number(data.锚点楼层 ?? -1);
    if (读降级锁定 && 原锚点 < 0) { console.warn('[剧情导演] 当前处于账本读取降级锁定状态，拒绝用未锚定账本覆盖磁盘'); return false; }
    const 最新 = useHost().chat.lastMessageId();
    const 写 = (锚: number) => writeStateSnapshot(data, 锚, typeof data.处理到楼层 === 'number' ? data.处理到楼层 : 0, false, null, '手动');
    // 原锚点有效且楼层还在时写回原处，否则退回最新楼（避免 重新推进 / 删楼回退 后锚点漂移）
    const 楼层还在 = 楼层存在;
    const 原锚点有效 = 原锚点 >= 0 && 原锚点 <= 最新;
    if (原锚点有效 && 楼层还在(原锚点)) return 写(原锚点);
    if (最新 === 原锚点) return false;
    const 落盘 = 写(最新);
    if (落盘) data.锚点楼层 = 最新;
    return 落盘;
  } catch (error) {
    console.error('[剧情导演] 保存账本失败:', error);
    toastError(`剧情导演: 保存失败 ${error instanceof Error ? error.message : String(error)}`, '剧情导演');
    return false;
  }
}

export interface 存档结果 { 落盘: boolean; 锚点楼层: number; 数据: 导演账本; 说明: string; }

export function 保存推进结果(data: 导演账本, 锚点楼层: number): 存档结果 {
  const 旧处理到 = data.处理到楼层, 旧清空层 = data.清空层;
  data.处理到楼层 = 锚点楼层; data.清空层 = 0;
  const 落盘 = writeStateSnapshot(data, 锚点楼层, 锚点楼层, true, null, '推进');
  if (!落盘) { data.处理到楼层 = 旧处理到; data.清空层 = 旧清空层; }
  return { 落盘, 锚点楼层: 落盘 ? 锚点楼层 : -1, 数据: 落盘 ? { ...data, 锚点楼层 } : data, 说明: 落盘 ? `账本已存进楼层 #${锚点楼层}` : `楼层 #${锚点楼层} 写不进去, 快照没落盘` };
}

export function discardSnapshotAt(floorId: number): boolean {
  const meta = loadMeta();
  if (!meta.快照楼层.includes(floorId)) return false;
  meta.快照楼层 = meta.快照楼层.filter(floor => floor !== floorId);
  if (!saveMeta(meta)) { console.error('[剧情导演] 撤销快照后 meta 没写回去 —— 已中止删除楼层快照以保持磁盘一致'); return false; }
  删楼层快照(floorId);
  return true;
}

export function clearAllData(): number {
  const meta = loadMeta(), fresh = emptyMeta(), 末层 = 读末层安全();
  if (末层 >= 0) fresh.清空层 = 末层;
  if (!saveMeta(fresh, { 同步内置记忆: [], 合并历史档案池: null })) {
    console.error('[剧情导演] 清空账本后 meta 没写回去 —— 已保留原楼层快照以保持磁盘一致');
    return meta.清空层;
  }
  for (const floorId of meta.快照楼层) 删楼层快照(floorId);
  if (fresh.清空层 > 0) 清理孤儿快照楼层(fresh.清空层, [], true);
  const 原纸条 = 读玩家纸条();
  if (原纸条.内容 || 原纸条.剩余轮数 > 0 || 原纸条.暂缓轮数 > 0) 写玩家纸条(空玩家纸条());
  写书纲覆盖(空书纲覆盖());
  清空待合并内置记忆(读当前聊天ID() || undefined);
  读降级锁定 = false;
  return fresh.清空层;
}