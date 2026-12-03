// 剧情导演 · 剧情账本怎么落盘、怎么读回、怎么迁移、怎么清空(同族户型, 与烟火 保存世界状态.ts 同款)。
//
// 存储结构 (v1):
// - 聊天变量 `剧情导演` 只存轻量元数据: 哪些楼层有快照(索引) + 清空层
// - 账本本体(章回/伏笔/冲突/弧线/当前指令/张力/统计)整体存在**楼层变量**里, 每次引擎推进写入
//   本次分析的最后一条楼层。快照随楼层存亡——删楼/重roll/切分支时账本自动回退。
// - 楼层 hash 校验沿用同族决定: 已移除(主AI楼层在快照写入后仍会变动, hash 失配会把正常游玩误判为"被编辑")。
// 这一层不碰 Vue / pinia, 平台访问全部走 useHost(), 可脱离界面单独测。
import { useHost } from './host';
import type { 导演账本 } from './schema';
import { getSettings } from './settings';
import { toastError, toastWarning } from './toast';
import { 错误文本 } from './世界书落点';

// STORAGE_KEY / DATA_VERSION 随离线熔断一起搬进了 运行状态.ts(两者都只服务 chat meta 与快照登记)。
// 这里 import 进来自己用; STORAGE_KEY 仍原样再导出(调用方从 快照 取它), DATA_VERSION 没有外部
// 消费者就**不再转发** —— 转发没人用的名字, 只会让"这个符号谁拥有"多出一条假路径。
import { STORAGE_KEY, DATA_VERSION, 写玩家纸条, 读玩家纸条, 空玩家纸条, 读聊天内置记忆, 内置记忆等价, 读历史档案池 } from './运行状态';
import { 清空待合并内置记忆, 合并内置记忆 } from './导演记忆';
// 楼层快照的索引/有效性/护栏已抽到共用层（2026-11-20 C1）。
// ⚠ **只接了读路径**：写入路径有 consumeClearLayer / 手改锚点选择 / 本体裁剪那套，内核没有。
import { 取最新有效 } from '../共用/楼层快照';
import type { 快照存储 } from '../共用/楼层快照';
export { STORAGE_KEY } from './运行状态';
/** 楼层快照默认保留份数(设置「导演.快照保留份数」可调, 默认 30) */
export const SNAPSHOT_LIMIT = 30;

// 空账本与旧快照迁移已独立成 账本迁移.ts —— schema 一改最先坏的就是那里。
// 这里 import 进来自己用(读快照要空账本/要迁移); emptyData 仍再导出(调用方从 快照 取它),
// sanitizeSnapshot 只有本文件在用, 不再转发。
import { emptyData, sanitizeSnapshot, 快照载荷 } from './账本迁移';
export { emptyData } from './账本迁移';

// 离线熔断 / 已剧终 的读写已独立成 运行状态.ts —— 它们与账本快照**完全无关**
// (失败时账本根本没落盘, 所以离线计数只能放 chat meta)。
// 这里 import 进来自己用(读快照要读 meta), 同时原样再导出, 既有调用方不用改 import。
import { emptyMeta, loadMeta, saveMeta, 读书纲覆盖 } from './运行状态';
import { 叠加覆盖 } from './书纲';
import type { ChatMeta } from './运行状态';
export { 熔断阈值, empty离线, 读离线状态, 记推进失败, 清推进失败, 设自动暂停, 读已剧终, 写已剧终 } from './运行状态';
export type { 离线状态 } from './运行状态';

// 终局三件(请求收官 / 落定剧终 / 解除剧终)已独立成 终局.ts —— 它们是纯函数, 原先却住在这个存储层里,
// 还让"存储"反过来依赖"指标域"(落定剧终 要 计算判据)。这里原样再导出, 既有调用方不用改 import。
export { 请求收官, 落定剧终, 解除剧终 } from './终局';



/** 读取账本: 从最新快照楼层往前找第一份**有效**快照(楼层被删/swipe 无快照则继续往前) */
/**
 * 2026-11-13 P1-9: 「账本读不到就返回空账本」以前是个**完全静默**的路径 ——
 * 面板显示"还没有章回/伏笔", 用户以为账本被清空了。
 * 现在：抛错与"聊天为空"分开报，并且 toast **只弹一次**（模块级标记；
 * 每次 reload 都弹等于噪音, 而这条路径可能每几秒被重试一次）。
 */
let 读取降级已提示 = false;
let 读取降级次数 = 0;
/**
 * 给用例/诊断看的计数（生产上没人调它不影响行为）。
 * 口径 = **抛错次数 + 走降级分支次数**：抛错本身也是"读不到"（宿主没就绪），只是不走提示。
 */
export function 账本读取降级计数(): number {
  return 读取降级次数;
}
/** 只给用例用：重置"提示过一次"的标记与计数 */
export function 重置账本读取降级(): void {
  读取降级已提示 = false;
  读取降级次数 = 0;
}
function 提示读取降级(原因: string): void {
  if (读取降级已提示) return;
  读取降级已提示 = true;
  console.warn(`[剧情导演] 账本暂时读不到（${原因}）—— 会自动重试`);
  try {
    toastWarning('剧情导演: 账本暂时读不到（聊天可能还在加载）—— 会自动重试, 不用手动处理', '剧情导演');
  } catch {
    // 提示失败不该影响读账本
  }
}

export function loadData(): 导演账本 {
  try {
    const meta = loadMeta();
    const floors = [...meta.快照楼层].sort((a, b) => a - b);
    // 先单独探一次末层：**抛错**要单独计数（"宿主没就绪"与"聊天为空"是两件事，
    // 否则永远查不出是谁在丢数据）。内核自己也会探一次，但内核不关心这个计数。
    try {
      useHost().chat.lastMessageId();
    }
    catch (error) {
      读取降级次数 += 1;
      console.warn('[剧情导演] 读取当前聊天楼层失败（宿主可能还没就绪）:', 错误文本(error));
    }

    // ── 2026-11-20 C1：索引/有效性/护栏走共用内核 ──
    //
    //  ⚠ **这一批同时补上了导演缺的 I-S2 护栏**（需求方 #433 ①）：
    //    原来导演**没有**"聊天未就绪 → 一个字节不写"这条 —— 而那正是
    //    "打开聊天，账本没了"这个数据丢失洞。彼方 11-20 补过、烟火早就有，导演一直缺。
    //
    //  ⚠ 写入路径没接内核（导演的 `writeStateSnapshot` 有 `consumeClearLayer` / 手改锚点
    //     选择 / 快照本体裁剪那套，内核没有对应能力）。
    const 读结果 = 取最新有效(建快照存储());

    if (读结果.未就绪) {
      // 与原来的提示行为一致：计数 + 只提示一次
      读取降级次数 += 1;
      提示读取降级(`${floors.length} 份快照登记着, 但读不到当前聊天楼层`);
      return { ...emptyData(), 清空层: meta.清空层, 已剧终: !!meta.已剧终 };
    }

    if (读结果.载荷) {
      // 内核判出"这些层真的被删了" → 清索引（与原来同一时机）
      if (读结果.已删楼层.length > 0) {
        meta.快照楼层 = meta.快照楼层.filter(楼层 => !读结果.已删楼层.includes(楼层));
        // 2026-11-13 H-1: 登记失败要可见（这次只是清理脏楼层，失败不影响本次装载，但下次还会再清理一遍）
        if (!saveMeta(meta)) console.error('[剧情导演] 清理失效快照楼层后, meta 没写回去 —— 下次装载会再清理一遍');
      }
      const snapshot = 解引用历史档案(读结果.载荷, 读历史档案池());
      const 清洗后 = sanitizeSnapshot(snapshot);
      // P8r：内置记忆本体改存聊天级变量单份（不再复印 30 遍进楼层快照）；同时向后兼容老楼层快照里嵌着的 内置记忆
      const 合并后内置 = 合并内置记忆(读聊天内置记忆(), 清洗后.内置记忆, 读结果.楼层, meta.清空层);
      const 账: 导演账本 = {
        ...清洗后,
        ...(合并后内置.length > 0 ? { 内置记忆: 合并后内置 } : { 内置记忆: undefined }),
        锚点楼层: 读结果.楼层,
        处理到楼层: Number(snapshot.处理到楼层) || 0,
        清空层: meta.清空层,
        // 已剧终双写取"或": 账本侧随快照回退, meta 侧不会 → 剧终不该被删楼/回退悄悄撤销
        已剧终: !!snapshot.已剧终 || !!meta.已剧终,
      };
      if (!账.内置记忆) delete 账.内置记忆;
      // 第二轮方案 2.1: 用户对书纲的编辑/锁定/否决**不随快照回滚**, 每次装载都叠上来
      账.书纲 = 叠加覆盖(账.书纲 ?? null, 读书纲覆盖());
      return 账;
    }

    // 没有命中 → 清掉内核判出的已删楼层，返回空账本
    if (读结果.已删楼层.length > 0) {
      meta.快照楼层 = meta.快照楼层.filter(楼层 => !读结果.已删楼层.includes(楼层));
      if (!saveMeta(meta)) console.error('[剧情导演] 清理失效快照楼层后, meta 没写回去 —— 下次装载会再清理一遍');
    }
    let 当前末层 = -1;
    try {
      当前末层 = useHost().chat.lastMessageId();
    } catch {
      当前末层 = -1;
    }
    const 聊天记忆 = 当前末层 >= 0 ? 合并内置记忆(读聊天内置记忆(), [], 当前末层, meta.清空层) : [];
    const 账: 导演账本 = {
      ...emptyData(),
      ...(聊天记忆.length > 0 ? { 内置记忆: 聊天记忆 } : {}),
      清空层: meta.清空层,
      已剧终: !!meta.已剧终,
    };
    账.书纲 = 叠加覆盖(账.书纲 ?? null, 读书纲覆盖());
    return 账;
  } catch (error) {
    console.warn('[剧情导演] 读取账本失败, 使用空账本:', error);
    return emptyData();
  }
}

/**
 * 把导演的宿主接成内核的 `快照存储`（2026-11-20 C1）。
 *
 * ⚠ **只接读路径**：写入路径有 `consumeClearLayer` / 手改锚点选择 / 快照本体裁剪那套，
 *    内核没有对应能力。硬接会改变行为。
 */
function 建快照存储(): 快照存储 {
  return {
    读索引: () => {
      const meta = loadMeta();
      return { 快照楼层: [...meta.快照楼层] };
    },
    // 读路径不该写索引 —— 真被调用说明逻辑有误
    写索引: () => false,
    楼层还在: (楼层) => {
      try {
        return !!useHost().chat.messages(楼层)[0];
      }
      catch {
        return false;
      }
    },
    读楼层: (楼层) => {
      try {
        const raw = useHost().vars.get({ type: 'message', message_id: 楼层 })?.[STORAGE_KEY];
        return raw && typeof raw === 'object' ? raw as any : null;
      }
      catch {
        return null;
      }
    },
    写楼层: () => {
      throw new Error('[剧情导演] 读路径不该写楼层');
    },
    删楼层: (楼层) => {
      try {
        useHost().vars.del(STORAGE_KEY, { type: 'message', message_id: 楼层 });
      }
      catch {
        // 楼层可能已不存在
      }
    },
    末层: () => useHost().chat.lastMessageId(),
  };
}

type 历史档案池 = Record<string, unknown>;
const 历史档案子键们 = ['伏笔', '冲突', '弧线', '章回', '角色命运', '归档记录'] as const;

function 稳定串(值: unknown): string {
  if (Array.isArray(值)) return `[${值.map(稳定串).join(',')}]`;
  if (值 && typeof 值 === 'object') {
    return `{${Object.keys(值).sort().map(键 => `${JSON.stringify(键)}:${稳定串((值 as Record<string, unknown>)[键])}`).join(',')}}`;
  }
  return JSON.stringify(值 ?? null);
}

function 档案指纹(文本: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9747b28c;
  for (let i = 0; i < 文本.length; i++) {
    const c = 文本.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
    h2 = (h2 ^ (h2 >>> 15)) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** 将历史档案各数组按内容指纹收入单份池，快照里只保留轻量引用清单（对齐烟火 烟火_归档） */
function 历史档案入池(
  档案: Record<string, any> | null | undefined,
  池: 历史档案池,
): { 引用: Record<string, string[]>; 新增: 历史档案池; 有条目: boolean } {
  const 引用: Record<string, string[]> = {};
  const 新增: 历史档案池 = {};
  let 有条目 = false;
  if (!档案 || typeof 档案 !== 'object') return { 引用, 新增, 有条目 };
  for (const 子键 of 历史档案子键们) {
    const 列表 = Array.isArray(档案[子键]) ? 档案[子键] : [];
    if (列表.length === 0) continue;
    有条目 = true;
    const 前缀 = `${子键[0]}_`;
    const 键列: string[] = [];
    for (const 条目 of 列表) {
      const 串 = 稳定串(条目);
      const 根 = `${前缀}${档案指纹(串)}`;
      let 键 = 根;
      for (let n = 2; ; n++) {
        const 已有 = 键 in 新增 ? 新增[键] : 池[键];
        if (已有 === undefined || 稳定串(已有) === 串) break;
        键 = `${根}-${n}`;
      }
      if (池[键] === undefined && 新增[键] === undefined) 新增[键] =条目;
      键列.push(键);
    }
    引用[子键] = 键列;
  }
  return { 引用, 新增, 有条目 };
}

/** 读回快照时把 历史档案引用 还原为 历史档案（老快照直接内嵌 历史档案 时原样透传） */
function 解引用历史档案(snapshot: Record<string, any>, 池: 历史档案池): Record<string, any> {
  const 引用 = snapshot?.历史档案引用;
  if (!引用 || typeof 引用 !== 'object' || Array.isArray(引用)) return snapshot;
  const 还原: Record<string, unknown[]> = {};
  for (const 子键 of 历史档案子键们) {
    const 键列 = Array.isArray(引用[子键]) ? 引用[子键] : [];
    还原[子键] = 键列
      .map((键: unknown) => (typeof 键 === 'string' ? 池[键] : undefined))
      .filter(条目 => 条目 !== undefined);
  }
  return { ...snapshot, 历史档案: 还原 };
}

/** 增量孤儿清理水位（同一聊天首次写入全扫 0..anchor，后续仅扫上次水位到当前锚点的新增楼层） */
let 孤儿清理水位: { 聊天: string; 锚点: number } | null = null;

/** 清理被酒馆/MVU 继承到非索引楼层（尤其是奇数用户楼）上的导演旧快照副本 */
function 清理孤儿快照楼层(anchorFloor: number, retained: number[], 强制全扫 = false): void {
  const retainedSet = new Set(retained);
  let 聊天: string | null = null;
  try {
    聊天 = useHost().chat.currentChatId?.() ?? null;
  } catch {
    聊天 = null;
  }
  let 实时末层 = -1;
  try {
    实时末层 = useHost().chat.lastMessageId();
  } catch {
    实时末层 = -1;
  }
  // 删楼回退导致当前最高楼层（或实时末层）低于上次扫描水位时，重置水位为 0 全量重扫
  const 回退到水位前 =
    孤儿清理水位 !== null &&
    聊天 !== null &&
    孤儿清理水位.聊天 === 聊天 &&
    (anchorFloor < 孤儿清理水位.锚点 || (实时末层 >= 0 && 实时末层 < 孤儿清理水位.锚点));
  if (回退到水位前) {
    孤儿清理水位 = { 聊天: 聊天!, 锚点: 0 };
  }
  const 同聊续扫 =
    !强制全扫 &&
    !回退到水位前 &&
    聊天 !== null &&
    孤儿清理水位 !== null &&
    孤儿清理水位.聊天 === 聊天 &&
    anchorFloor >= 孤儿清理水位.锚点;
  const 起始 = 同聊续扫 ? Math.max(0, 孤儿清理水位!.锚点) : 0;
  for (let fid = 起始; fid <= anchorFloor; fid++) {
    if (retainedSet.has(fid)) continue;
    try {
      const fv = useHost().vars.get({ type: 'message', message_id: fid });
      if (fv && Object.prototype.hasOwnProperty.call(fv, STORAGE_KEY)) {
        useHost().vars.del(STORAGE_KEY, { type: 'message', message_id: fid });
      }
    } catch {
      // 楼层不存在或读取失败时忽略
    }
  }
  if (聊天 !== null) 孤儿清理水位 = { 聊天, 锚点: anchorFloor };
}

function buildSnapshotPayload(
  data: 导演账本,
  anchorFloor: number,
  processedFloor: number,
  档案池: 历史档案池 = {},
): { payload: Record<string, any>; 新增档案池: 历史档案池 } | null {
  let message = null;
  try {
    message = useHost().chat.messages(anchorFloor)[0] ?? null;
  } catch {
    message = null;
  }
  if (!message) return null;
  // 2026-11-12(架构深化 ①): 数据部分由 `账本字段表` 派生 —— 这里不再逐个列字段。
  // 以前"存了没读/读了没存"只能靠一个正则扫源码的用例兜着, 现在是结构性的。
  // P8r：内置记忆全量本体改存聊天级单份变量，不复印 30 遍进楼层快照，避免聊天文件膨胀 30 倍。
  // 历史档案同样改存聊天级单份内容池，楼层快照只留引用清单（删楼回退仍 100% 精确）。
  const 数据载荷 = 快照载荷(data);
  delete 数据载荷.内置记忆;
  const 入池结果 = 历史档案入池(数据载荷.历史档案, 档案池);
  delete 数据载荷.历史档案;
  return {
    payload: {
      版本: DATA_VERSION,
      楼层: anchorFloor,
      处理到楼层: processedFloor,
      ...数据载荷,
      ...(入池结果.有条目 ? { 历史档案引用: 入池结果.引用 } : {}),
    },
    新增档案池: 入池结果.新增,
  };
}

function writeFloorVariables(payload: Record<string, any>) {
  useHost().vars.update(variables => {
    variables[STORAGE_KEY] = payload;
    return variables;
  }, { type: 'message', message_id: payload.楼层 });
}

function snapshotLimit(): number {
  let limit = SNAPSHOT_LIMIT;
  try {
    const configured = getSettings().导演.快照保留份数;
    if (Number.isFinite(configured) && configured >= 1) limit = Math.min(100, Math.round(configured));
  } catch {
    // 设置读取失败用默认值
  }
  return limit;
}

/**
 * 把账本整体写成一份楼层快照。@param consumeClearLayer 成功写入后是否清零「清空层」。
 */
export function writeStateSnapshot(data: 导演账本, anchorFloor: number, processedFloor: number, consumeClearLayer: boolean, metaInput: ChatMeta | null = null): boolean {
  const meta = metaInput ?? loadMeta();
  const 构建 = buildSnapshotPayload(data, anchorFloor, processedFloor, 读历史档案池());
  if (!构建) {
    console.warn(`[剧情导演] 楼层 #${anchorFloor} 不存在, 无法保存快照`);
    return false;
  }
  const { payload, 新增档案池 } = 构建;
  try {
    writeFloorVariables(payload);
  } catch (error) {
    console.error(`[剧情导演] 写入楼层快照失败(楼层 #${anchorFloor}):`, error);
    return false;
  }
  const 原快照楼层 = [...meta.快照楼层];
  const 原有同层快照 = 原快照楼层.includes(anchorFloor);
  const 原楼层串 = 原快照楼层.join(',');
  const 原清空层 = meta.清空层;
  meta.快照楼层 = meta.快照楼层.filter(floor => floor !== anchorFloor);
  meta.快照楼层.push(anchorFloor);
  meta.快照楼层.sort((a, b) => a - b);
  const limit = snapshotLimit();
  // 先收集待删超限楼层，等 saveMeta 成功落盘后再物理删除，避免 saveMeta 失败导致最老快照不可逆丢失
  const 待删超限楼层: number[] = [];
  while (meta.快照楼层.length > limit) {
    待删超限楼层.push(meta.快照楼层.shift() as number);
  }
  if (consumeClearLayer) meta.清空层 = 0;

  // P8r：合并 meta、聊天级内置记忆与历史档案池为单次 chat 变量写入；三者都未变化时跳过多余写盘
  const meta有变化 = meta.快照楼层.join(',') !== 原楼层串 || meta.清空层 !== 原清空层;
  const 待存记忆 = Array.isArray(data.内置记忆) && data.内置记忆.length > 0
    ? 合并内置记忆(data.内置记忆, [], anchorFloor, meta.清空层)
    : [];
  const 现有聊天记忆 = 读聊天内置记忆();
  const 记忆有变化 = !内置记忆等价(待存记忆, 现有聊天记忆);
  const 档案池有新增 = Object.keys(新增档案池).length > 0;

  if (meta有变化 || 记忆有变化 || 档案池有新增) {
    // 2026-11-13 批次H-1: 索引登记失败 = 这次快照**白写**（下次 loadData 找不到它）→ 必须如实返回 false
    if (
      !saveMeta(meta, {
        ...(记忆有变化 ? { 同步内置记忆: 待存记忆 } : {}),
        ...(档案池有新增 ? { 合并历史档案池: 新增档案池 } : {}),
      })
    ) {
      meta.快照楼层 = 原快照楼层;
      meta.清空层 = 原清空层;
      // 若本次是向新楼层写入快照，清理刚写入的孤儿楼层变量（已有同层旧快照时不删）
      if (!原有同层快照) {
        try {
          useHost().vars.del(STORAGE_KEY, { type: 'message', message_id: anchorFloor });
        } catch {
          // 忽略
        }
      }
      console.error(`[剧情导演] 快照已写进楼层 #${anchorFloor}, 但索引或内置记忆没登记成功 —— 下次读回会跳过它`);
      return false;
    }
  }
  for (const removed of 待删超限楼层) {
    try {
      useHost().vars.del(STORAGE_KEY, { type: 'message', message_id: removed });
    } catch {
      // 楼层可能已不存在, 忽略
    }
  }
  // 索引与档案池落盘成功后，顺手清掉被酒馆/MVU 继承到非索引/用户楼层的旧副本
  清理孤儿快照楼层(anchorFloor, meta.快照楼层);
  console.info(`[剧情导演] 快照写入楼层 #${anchorFloor} (章回=${payload.章回 ? payload.章回.章号 : '无'}, 伏笔=${payload.伏笔.length}, 冲突=${payload.冲突.length}, 弧线=${payload.弧线.length}, 记忆=${待存记忆.length}条单份, 保留${meta.快照楼层.length}/${limit}份)`);
  return true;
}

/** 界面手动编辑用: 写回**原来那一楼的锚点**, 不改变进度(2026-11-11 修) */
export function saveData(data: 导演账本): boolean {
  try {
    const 最新 = useHost().chat.lastMessageId();
    const 原锚点 = Number(data.锚点楼层 ?? -1);
    /**
     * 手改账本只改**内容**, 不该改"这次编排算在哪一楼层"。
     *
     * 以前无条件写 `lastMessageId` —— 于是"只改了一个伏笔状态"也会把锚点挪到最新楼, 后果有两个:
     *   ① `取撤销楼层(锚点, 最新楼)` 会认为这一层推过 → 「重新推进」撤掉重来(而不是当普通推进);
     *   ② 删楼回退的粒度错位: 锚点越新, 能回退的楼层越少。
     * 所以: 原锚点还有效(≥0 且不超过最新楼)就写回原处; 只有从没推进过(-1)才用最新楼占位;
     * 原锚点那楼已经被删了 → 退回最新楼(否则 buildSnapshotPayload 拿不到楼层, 手改白丢)。
     */
    const 原锚点有效 = 原锚点 >= 0 && 原锚点 <= 最新;
    const 处理到 = typeof data.处理到楼层 === 'number' ? data.处理到楼层 : 0;
    const 写 = (锚: number) => writeStateSnapshot(data, 锚, 处理到, false);
    /** 那一楼还在不在（删楼回退后原锚点会指向一个不存在的楼层） */
    const 楼层还在 = (锚: number): boolean => {
      try {
        return !!useHost().chat.messages(锚)[0];
      } catch {
        return false;
      }
    };
    /**
     * 2026-11-13 批次H-3: 把「锚点无效 / 楼层被删」与「写入失败」分开。
     *
     * 旧写法 `if (原锚点有效 && 写(原锚点)) return true;` 在**写原锚点失败**时也会掉到
     * 「改写到最新楼」那条路 —— 那正是上面注释说要修掉的锚点漂移（删楼回退粒度错位、
     * `取撤销楼层` 误判为已推）。
     * 但**"那楼被删了"仍然必须退回最新楼**（否则 buildSnapshotPayload 拿不到楼层，手改白丢）——
     * 那是"锚点失效"，不是"写入失败"，所以用 `楼层还在()` 判，而不是用"写成功没成功"判。
     */
    if (原锚点有效 && 楼层还在(原锚点)) return 写(原锚点);
    return 最新 !== 原锚点 ? 写(最新) : false;
  } catch (error) {
    console.error('[剧情导演] 保存账本失败:', error);
    toastError(`剧情导演: 保存失败 ${error instanceof Error ? error.message : String(error)}`, '剧情导演');
    return false;
  }
}

export interface 存档结果 {
  落盘: boolean;
  锚点楼层: number;
  数据: 导演账本;
  说明: string;
}

/** 一轮引擎推进跑完后的落盘: 锚点 = 本次分析的最后一条楼层, 成功才消费清空层 */
export function 保存推进结果(data: 导演账本, 锚点楼层: number): 存档结果 {
  /**
   * 2026-11-13 批次H-2: 落盘失败要把内存改回去。
   *
   * `writeStateSnapshot` 的 payload 要读 `data.处理到楼层`，所以这两行**必须先设**；
   * 但以前落盘失败也不回滚 —— 于是 `处理到楼层` 已前进、`清空层` 已清 0，
   * 内存与磁盘分叉，下一轮会以为"这一层已经推过了"（删除/回退时尤其危险）。
   */
  const 旧处理到 = data.处理到楼层;
  const 旧清空层 = data.清空层;
  data.处理到楼层 = 锚点楼层;
  data.清空层 = 0;
  const 落盘 = writeStateSnapshot(data, 锚点楼层, 锚点楼层, true);
  if (!落盘) {
    data.处理到楼层 = 旧处理到;
    data.清空层 = 旧清空层;
  }
  return {
    落盘,
    锚点楼层: 落盘 ? 锚点楼层 : -1,
    数据: 落盘 ? { ...data, 锚点楼层 } : data,
    说明: 落盘 ? `账本已存进楼层 #${锚点楼层}` : `楼层 #${锚点楼层} 写不进去, 快照没落盘`,
  };
}

/** 撤销指定楼层的快照(面板「重新推进」用) */
export function discardSnapshotAt(floorId: number): boolean {
  const meta = loadMeta();
  if (!meta.快照楼层.includes(floorId)) return false;
  meta.快照楼层 = meta.快照楼层.filter(floor => floor !== floorId);
  // 2026-11-13 H-1 + C2: meta 写回失败时不物理删除楼层快照，保持索引与楼层一致并如实返回 false
  if (!saveMeta(meta)) {
    console.error('[剧情导演] 撤销快照后 meta 没写回去 —— 已中止删除楼层快照以保持磁盘一致');
    return false;
  }
  try {
    useHost().vars.del(STORAGE_KEY, { type: 'message', message_id: floorId });
  } catch {
    // 忽略
  }
  return true;
}

/** 清空全部账本数据: 先重置元数据, 成功后物理删除所有楼层快照并记录当前楼层为「清空层」 */
export function clearAllData(): number {
  const meta = loadMeta();
  const fresh = emptyMeta();
  try {
    fresh.清空层 = useHost().chat.lastMessageId();
  } catch {
    // 保持 0
  }
  // C2: 先落盘重置 meta（含内置记忆与历史档案池），失败时保留旧楼层快照不破坏磁盘一致性
  if (!saveMeta(fresh, { 同步内置记忆: [], 合并历史档案池: null })) {
    console.error('[剧情导演] 清空账本后 meta 没写回去 —— 已保留原楼层快照以保持磁盘一致');
    return meta.清空层;
  }
  for (const floorId of meta.快照楼层) {
    try {
      useHost().vars.del(STORAGE_KEY, { type: 'message', message_id: floorId });
    } catch {
      // 忽略
    }
  }
  if (fresh.清空层 > 0) 清理孤儿快照楼层(fresh.清空层, [], true);
  // P8l: 清空账本时一并清掉当前聊天的玩家纸条与暂缓催戏计数，避免旧局暂缓残留在新局生效（本来为空时不重复写盘）
  const 原纸条 = 读玩家纸条();
  if (原纸条.内容 || 原纸条.剩余轮数 > 0 || 原纸条.暂缓轮数 > 0) {
    写玩家纸条(空玩家纸条());
  }
  // P8p: 清空账本时一并清掉后台待合并内置记忆缓冲，避免旧局异步结果串入新局
  清空待合并内置记忆();
  return fresh.清空层;
}