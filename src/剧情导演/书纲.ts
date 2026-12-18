import type { 伏笔 } from './schema';

export const 真相状态列表 = ['潜藏', '逼近', '已揭晓', '已废弃'] as const;
export type 真相状态 = (typeof 真相状态列表)[number];
export const 活跃真相上限 = 5;
export const 新档书纲顺延轮数 = 4;

export interface 深层真相 { ID: string; 真相: string; 揭晓时机: string; 线索计划: string[]; 状态: 真相状态; 修订原因: string[]; 来源: '导演' | '用户'; 锁定: boolean; }
export interface 人物暗线 { 角色ID: string; 暗线: string; }
export interface 书纲欲望 { 想要: string; 为什么是现在: string; 输了失去: string; }
export interface 书纲B线 { 谁: string; 争什么: string; 现在到哪: string; 最后更新场?: number; }
export interface 宿命镜像 { 谁: string; 相似起点: string; 相反抉择: string; }
export interface 书纲 {
  题材基调?: string; 核心问题: string; 欲望: 书纲欲望 | null; B线: 书纲B线 | null;
  软肋与执念?: string[]; 宿命镜像?: 宿命镜像 | null; 深层真相: 深层真相[]; 人物暗线: 人物暗线[]; 下一真相序号: number; 生成场: number;
}
export interface 书纲覆盖 {
  真相: Record<string, { 真相?: string; 揭晓时机?: string; 线索计划?: string[]; 锁定?: boolean }>;
  否决: Record<string, string>; 题材基调?: string; 核心问题?: string; 欲望?: string; B线?: string; 请求重写?: boolean;
}
export interface 书纲合并结果 { 书纲: 书纲 | null; 拒绝: string[]; 有变化: boolean; }

export const 空书纲覆盖 = (): 书纲覆盖 => ({ 真相: {}, 否决: {} });
const 文本 = (v: unknown) => String(v ?? '').trim();
const 文本数组 = (v: unknown): string[] => (Array.isArray(v) ? v.map(文本).filter(Boolean) : []);
const 活跃真相 = (项: 深层真相) => 项.状态 !== '已废弃' && 项.状态 !== '已揭晓';
const 去重并集 = (a: readonly string[] = [], b: readonly string[] = []): string[] => [...new Set([...a, ...b])];
const 有自有键 = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

function 规范化字段对象<K extends string>(raw: any, keys: readonly K[]): Record<K, string> | null {
  if (!raw || typeof raw !== 'object') return null;
  const out = {} as Record<K, string>;
  let 非空 = false;
  for (const key of keys) { const val = 文本(raw[key]); out[key] = val; if (val) 非空 = true; }
  return 非空 ? out : null;
}

function 规范化真相(raw: any): 深层真相 | null {
  if (!raw || typeof raw !== 'object') return null;
  const 真相 = 文本(raw.真相);
  if (!真相) return null;
  return {
    ID: 文本(raw.ID), 真相, 揭晓时机: 文本(raw.揭晓时机), 线索计划: 文本数组(raw.线索计划),
    状态: (真相状态列表 as readonly string[]).includes(raw.状态) ? (raw.状态 as 真相状态) : '潜藏',
    修订原因: 文本数组(raw.修订原因), 来源: raw.来源 === '用户' ? '用户' : '导演', 锁定: raw.锁定 === true,
  };
}

export const 规范化欲望 = (raw: any): 书纲欲望 | null => 规范化字段对象(raw, ['想要', '为什么是现在', '输了失去'] as const);
export const 规范化宿命镜像 = (raw: any): 宿命镜像 | null => 规范化字段对象(raw, ['谁', '相似起点', '相反抉择'] as const);
export function 规范化B线(raw: any): 书纲B线 | null {
  const base = 规范化字段对象(raw, ['谁', '争什么', '现在到哪'] as const);
  if (!base) return null;
  const 最后更新场 = Math.max(0, Math.round(Number(raw.最后更新场) || 0));
  return 最后更新场 > 0 ? { ...base, 最后更新场 } : base;
}

export function 规范化书纲(raw: any): 书纲 | null {
  if (!raw || typeof raw !== 'object') return null;
  const 软肋与执念 = 文本数组(raw.软肋与执念);
  const 宿命镜像 = 规范化宿命镜像(raw.宿命镜像);
  const 深层真相 = (Array.isArray(raw.深层真相) ? raw.深层真相 : []).map(规范化真相).filter((x: 深层真相 | null): x is 深层真相 => !!x);
  const 人物暗线 = (Array.isArray(raw.人物暗线) ? raw.人物暗线 : [])
    .filter((x: any) => x && typeof x === 'object')
    .map((x: any) => ({ 角色ID: 文本(x.角色ID), 暗线: 文本(x.暗线) }))
    .filter((x: 人物暗线) => x.角色ID && x.暗线);
  const 题材基调 = 文本(raw.题材基调), 核心问题 = 文本(raw.核心问题), 欲望 = 规范化欲望(raw.欲望), B线 = 规范化B线(raw.B线);
  if (!题材基调 && !核心问题 && !欲望 && !B线 && !软肋与执念.length && !宿命镜像 && !深层真相.length && !人物暗线.length) return null;
  const 最大号 = 深层真相.reduce((m: number, 项: 深层真相) => Math.max(m, Number(/^T(\d+)$/i.exec(项.ID)?.[1]) || 0), 0);
  return {
    ...(题材基调 ? { 题材基调 } : {}), 核心问题, 欲望, B线,
    ...(软肋与执念.length ? { 软肋与执念 } : {}), ...(宿命镜像 ? { 宿命镜像 } : {}),
    深层真相, 人物暗线, 下一真相序号: Math.max(1, Number(raw.下一真相序号) || 1, 最大号 + 1), 生成场: Math.max(0, Number(raw.生成场) || 0),
  };
}

const 文本覆盖字段 = ['题材基调', '核心问题', '欲望', 'B线'] as const;

export function 规范化书纲覆盖(raw: any): 书纲覆盖 {
  const out = 空书纲覆盖();
  if (!raw || typeof raw !== 'object') return out;
  if (raw.真相 && typeof raw.真相 === 'object') {
    for (const [ID, 值] of Object.entries<any>(raw.真相)) {
      if (!值 || typeof 值 !== 'object') continue;
      const 项: 书纲覆盖['真相'][string] = {};
      if (typeof 值.真相 === 'string' && 值.真相.trim()) 项.真相 = 值.真相.trim();
      if (typeof 值.揭晓时机 === 'string') 项.揭晓时机 = 值.揭晓时机.trim();
      if (Array.isArray(值.线索计划)) 项.线索计划 = 文本数组(值.线索计划);
      if (typeof 值.锁定 === 'boolean') 项.锁定 = 值.锁定;
      if (Object.keys(项).length) out.真相[ID] = 项;
    }
  }
  if (raw.否决 && typeof raw.否决 === 'object') for (const [ID, 原因] of Object.entries(raw.否决)) out.否决[ID] = 文本(原因);
  for (const key of 文本覆盖字段) if (typeof raw[key] === 'string' && raw[key].trim()) out[key] = raw[key].trim();
  if (raw.请求重写 === true) out.请求重写 = true;
  return out;
}

export function 叠加覆盖(纲: 书纲 | null, 覆盖: 书纲覆盖 | null | undefined): 书纲 | null {
  if (!纲 || !覆盖) return 纲;
  const out: 书纲 = { ...纲, 深层真相: 纲.深层真相.map(项 => ({ ...项, 线索计划: [...项.线索计划], 修订原因: [...项.修订原因] })) };
  if (覆盖.题材基调) out.题材基调 = 覆盖.题材基调;
  if (覆盖.核心问题) out.核心问题 = 覆盖.核心问题;
  if (覆盖.欲望) out.欲望 = { 想要: 覆盖.欲望, 为什么是现在: out.欲望?.为什么是现在 ?? '', 输了失去: out.欲望?.输了失去 ?? '' };
  if (覆盖.B线) {
    const 旧 = out.B线;
    out.B线 = { 谁: 旧?.谁 ?? '', 争什么: 覆盖.B线, 现在到哪: 旧?.现在到哪 ?? '', ...(旧?.最后更新场 ? { 最后更新场: 旧.最后更新场 } : {}) };
  }
  for (const 项 of out.深层真相) {
    const 改 = 覆盖.真相[项.ID];
    if (改) {
      if (改.真相 !== undefined && 改.真相 !== 项.真相) { 项.真相 = 改.真相; 项.来源 = '用户'; }
      if (改.揭晓时机 !== undefined && 改.揭晓时机 !== 项.揭晓时机) { 项.揭晓时机 = 改.揭晓时机; 项.来源 = '用户'; }
      if (改.线索计划 !== undefined) 项.线索计划 = 改.线索计划;
      if (typeof 改.锁定 === 'boolean') 项.锁定 = 改.锁定;
    }
    if (有自有键(覆盖.否决, 项.ID) && 项.状态 !== '已废弃') {
      项.状态 = '已废弃'; 项.锁定 = false;
      项.修订原因.push(`用户否决${覆盖.否决[项.ID] ? `: ${覆盖.否决[项.ID]}` : ''}`);
    }
  }
  return out;
}

export function 合并书纲(旧: 书纲 | null, 候选raw: any, 当前场: number, 选项: { 重写?: boolean; 用户覆盖?: 书纲覆盖 | null } = {}): 书纲合并结果 {
  const 拒绝: string[] = [];
  const 暗线移除集 = new Set<string>();
  if (候选raw && typeof 候选raw === 'object' && Array.isArray(候选raw.人物暗线)) {
    for (const x of 候选raw.人物暗线) {
      const id = x && typeof x === 'object' ? 文本(x.角色ID) : '';
      if (id && (x.移除 === true || x.淡出 === true || (有自有键(x, '暗线') && !文本(x.暗线)))) 暗线移除集.add(id);
    }
  }
  const 候选 = 规范化书纲(候选raw) ?? (暗线移除集.size && 旧 ? { 核心问题: '', 欲望: null, B线: null, 深层真相: [], 人物暗线: [], 下一真相序号: 旧.下一真相序号, 生成场: 旧.生成场 } : null);
  if (!候选) return { 书纲: 旧, 拒绝, 有变化: false };

  const 基 = 旧 ?? { 核心问题: '', 欲望: null, B线: null, 深层真相: [], 人物暗线: [], 下一真相序号: 1, 生成场: 当前场 };
  let 序号 = Math.max(基.下一真相序号, 1);
  const 结果真相: 深层真相[] = 基.深层真相.map(项 => ({ ...项 }));
  if (选项.重写) {
    const 带回 = new Set(候选.深层真相.map(项 => 项.ID).filter(Boolean));
    for (const 项 of 结果真相) {
      if (项.锁定 || 项.来源 === '用户' || 带回.has(项.ID) || !活跃真相(项)) continue;
      项.状态 = '已废弃'; 项.修订原因 = [...项.修订原因, '用户要求整份重写'];
    }
  }

  const 按ID = new Map(结果真相.map(项 => [项.ID, 项]));
  const 归一 = (文: string) => String(文 ?? '').replace(/[\s\p{P}\p{S}]/gu, '');
  for (const 新 of 候选.深层真相) {
    const 旧条 = 新.ID ? 按ID.get(新.ID) : undefined;
    if (!旧条) {
      const 撞废 = 结果真相.find(项 => 项.状态 === '已废弃' && 归一(项.真相) && 归一(项.真相) === 归一(新.真相));
      if (撞废) { 拒绝.push(`书纲: 新真相和已废弃的 ${撞废.ID} 是同一条 → 不收(已废弃的真相不能换个编号复活)`); continue; }
      const 活跃数 = 结果真相.filter(活跃真相).length;
      if (活跃数 >= 活跃真相上限) { 拒绝.push(`书纲: 活跃真相已有 ${活跃数} 条(上限 ${活跃真相上限}), 新真相「${新.真相}」未收`); continue; }
      const 条: 深层真相 = { ...新, ID: `T${序号++}`, 来源: '导演', 锁定: false };
      结果真相.push(条); 按ID.set(条.ID, 条); continue;
    }
    if (新.真相 !== 旧条.真相 || (新.揭晓时机 && 新.揭晓时机 !== 旧条.揭晓时机)) {
      if (旧条.锁定 || 旧条.来源 === '用户') 拒绝.push(`书纲 ${旧条.ID}: ${旧条.锁定 ? '已锁定' : '用户改过'}, 导演不得改写真相/揭晓时机 → 保留原文`);
      else if (新.修订原因.some(原因 => !旧条.修订原因.includes(原因))) {
        旧条.真相 = 新.真相;
        if (新.揭晓时机) 旧条.揭晓时机 = 新.揭晓时机;
        旧条.修订原因 = 去重并集(旧条.修订原因, 新.修订原因);
      } else 拒绝.push(`书纲 ${旧条.ID}: 真相被改写但没给新的修订原因 → 保留原文(真相不得无理由改写)`);
    }
    旧条.线索计划 = 去重并集(旧条.线索计划, 新.线索计划);
    if (新.状态 !== 旧条.状态) {
      if (旧条.锁定 && 新.状态 === '已废弃') 拒绝.push(`书纲 ${旧条.ID}: 已锁定, 不得废弃`);
      else if (旧条.状态 === '已废弃') 拒绝.push(`书纲 ${旧条.ID}: 已废弃的真相不能复活(要用就另起一条)`);
      else 旧条.状态 = 新.状态;
    }
  }

  const 顶层原因 = 文本(候选raw?.修订原因);
  const 带场 = (项: 书纲B线, 场?: number): 书纲B线 => (场 && 场 > 0 ? { ...项, 最后更新场: 场 } : 项);
  const 准许改写 = (覆盖标记: unknown, 局部原因: unknown) => !覆盖标记 && (选项.重写 || (文本(局部原因) || 顶层原因).length >= 4);

  let 题材基调 = 基.题材基调 ?? '';
  if (候选.题材基调 && 候选.题材基调 !== 题材基调) {
    if (!题材基调 || 准许改写(选项.用户覆盖?.题材基调, '')) 题材基调 = 候选.题材基调;
    else if (选项.用户覆盖?.题材基调) 拒绝.push('书纲: 题材基调已由用户手改, 导演不得改写');
  }
  let 核心问题 = 基.核心问题;
  if (候选.核心问题 && 候选.核心问题 !== 核心问题) {
    if (!核心问题 || (选项.重写 && !选项.用户覆盖?.核心问题)) 核心问题 = 候选.核心问题;
    else 拒绝.push(选项.用户覆盖?.核心问题 ? '书纲: 核心问题已由用户手改, 导演不得改写' : '书纲: 核心问题已确立, 不随单轮输出改写(要改请在面板里改)');
  }
  let 欲望 = 基.欲望 ?? null;
  if (候选.欲望) {
    if (!欲望) 欲望 = 候选.欲望;
    else if (候选.欲望.想要 && 候选.欲望.想要 !== 欲望.想要) {
      if (准许改写(选项.用户覆盖?.欲望, 候选raw?.欲望?.修订原因)) {
        欲望 = { 想要: 候选.欲望.想要, 为什么是现在: 候选.欲望.为什么是现在 || 欲望.为什么是现在, 输了失去: 候选.欲望.输了失去 || 欲望.输了失去 };
      } else {
        拒绝.push(选项.用户覆盖?.欲望 ? '书纲: 主角欲望已由用户手改, 导演不得改写' : '书纲: 主角欲望已确立, 无修订原因不随单轮输出改写(要改可在面板改或附「修订原因」)');
      }
    } else {
      欲望 = { 想要: 欲望.想要, 为什么是现在: 欲望.为什么是现在 || 候选.欲望.为什么是现在, 输了失去: 欲望.输了失去 || 候选.欲望.输了失去 };
    }
  }
  let B线 = 基.B线 ?? null;
  if (候选.B线) {
    if (!B线) B线 = 带场(候选.B线, 当前场);
    else {
      const 谁变 = !!候选.B线.谁 && 候选.B线.谁 !== B线.谁, 补空谁 = !B线.谁 && !!候选.B线.谁;
      const 争变 = !!候选.B线.争什么 && 候选.B线.争什么 !== B线.争什么;
      const 进度变 = !!候选.B线.现在到哪 && 候选.B线.现在到哪 !== B线.现在到哪;
      if (((谁变 && !补空谁) || 争变) && !准许改写(选项.用户覆盖?.B线, 候选raw?.B线?.修订原因)) {
        拒绝.push(选项.用户覆盖?.B线 ? '书纲: B 线已由用户手改, 导演不得改写(只有「现在到哪」可以更新)' : '书纲: B 线的人和"在争什么"已确立, 无修订原因不随单轮改写(只有「现在到哪」可以更新; 若原人物仅系开局过场可附「修订原因」升级)');
        B线 = 带场({ 谁: 补空谁 ? 候选.B线.谁 : B线.谁, 争什么: B线.争什么, 现在到哪: 候选.B线.现在到哪 || B线.现在到哪 }, (进度变 || 补空谁) && 当前场 > 0 ? 当前场 : B线.最后更新场);
      } else {
        B线 = 带场({ 谁: 候选.B线.谁 || B线.谁, 争什么: 候选.B线.争什么 || B线.争什么, 现在到哪: 候选.B线.现在到哪 || B线.现在到哪 }, (进度变 || 谁变 || 争变) && 当前场 > 0 ? 当前场 : B线.最后更新场);
      }
    }
  }

  const 软肋 = 去重并集(基.软肋与执念, 候选.软肋与执念).filter(Boolean).filter((_, i) => i < 6);
  const 宿命镜像 = 候选.宿命镜像
    ? { 谁: 候选.宿命镜像.谁 || 基.宿命镜像?.谁 || '', 相似起点: 候选.宿命镜像.相似起点 || 基.宿命镜像?.相似起点 || '', 相反抉择: 候选.宿命镜像.相反抉择 || 基.宿命镜像?.相反抉择 || '' }
    : (基.宿命镜像 ?? null);
  const 暗线表 = new Map(基.人物暗线.map(项 => [项.角色ID, 项]));
  for (const id of 暗线移除集) 暗线表.delete(id);
  for (const 项 of 候选.人物暗线) if (!暗线移除集.has(项.角色ID)) 暗线表.set(项.角色ID, 项);

  return {
    书纲: {
      ...(题材基调 ? { 题材基调 } : {}), 核心问题, 欲望, B线,
      ...(软肋.length ? { 软肋与执念: 软肋 } : {}), ...(宿命镜像 ? { 宿命镜像 } : {}),
      深层真相: 结果真相, 人物暗线: [...暗线表.values()], 下一真相序号: 序号, 生成场: 旧?.生成场 || 当前场,
    },
    拒绝, 有变化: true,
  };
}

export function 挂靠伏笔(纲: 书纲 | null, 伏笔们: 伏笔[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  if (!纲) return out;
  for (const 项 of 纲.深层真相) out[项.ID] = [];
  for (const 条 of 伏笔们) { const ID = 文本(条.书纲ID); if (ID && out[ID]) out[ID].push(条.编号); }
  return out;
}

export const 判定已有历史上下文 = (账本: { 内置记忆?: unknown[]; 伏笔?: unknown[]; 角色命运?: unknown[] }, 锚点楼层 = 0, 索引条数 = 0): boolean =>
  锚点楼层 >= 14 || (账本.内置记忆?.length ?? 0) >= 3 || 索引条数 >= 3 || (账本.伏笔?.length ?? 0) + (账本.角色命运?.length ?? 0) >= 3;

export function 需要生成书纲(
  纲: 书纲 | null, 覆盖: 书纲覆盖 | null | undefined, 已分析轮数: number, 接管轮数: number,
  收尾中 = false, 选项: { 已有历史上下文?: boolean; 新档延后轮数?: number } = {},
): boolean {
  if (覆盖?.请求重写) return true;
  if (纲 && 纲.深层真相.some(活跃真相)) return false;
  if (纲 && 纲.深层真相.length > 0) return !收尾中;
  const 顺延 = 选项.已有历史上下文 ? 0 : Math.max(0, Number(选项.新档延后轮数) || 0);
  return 已分析轮数 + 1 >= 接管轮数 + 顺延;
}

export function 渲染书纲块(参数: {
  书纲: 书纲 | null; 伏笔: 伏笔[]; 需要生成: boolean; 请求重写: boolean; 否决: Record<string, string>; 有既有剧情: boolean;
}): string {
  const lines: string[] = [];
  const { 书纲: 纲 } = 参数;
  if (纲) {
    const 挂靠 = 挂靠伏笔(纲, 参数.伏笔);
    lines.push('【书纲(只有你知道; 永不下发给演员)】');
    if (纲.题材基调) lines.push(`题材基调(所有冲突、人物称谓与施压渠道必须严守此世界观，严禁串戏): ${纲.题材基调}`);
    if (纲.核心问题) lines.push(`核心问题: ${纲.核心问题}`);
    if (纲.欲望?.想要) {
      lines.push(`主角欲望(全剧脊梁): ${纲.欲望.想要}${纲.欲望.为什么是现在 ? `；为什么是现在: ${纲.欲望.为什么是现在}` : ''}${纲.欲望.输了失去 ? `；输了会失去: ${纲.欲望.输了失去}` : ''}`);
    }
    if (纲.B线?.谁 || 纲.B线?.争什么) {
      lines.push(`B 线(主题在这条线上被讨论, 不在主线上宣布): ${纲.B线?.谁 || '(没写)'} —— ${纲.B线?.争什么 || '(没写在争什么)'}${纲.B线?.现在到哪 ? `；现在到哪: ${纲.B线.现在到哪}` : ''}`);
    }
    if (纲.软肋与执念?.length) lines.push(`软肋与执念(生活幕养厚羁绊，两难/背叛优先瞄准它们而非临时抓背景板): ${纲.软肋与执念.join('；')}`);
    if (纲.宿命镜像?.谁) {
      lines.push(`宿命镜像(对照组人物·主角"如果不守底线就会变成他"): ${纲.宿命镜像.谁}${纲.宿命镜像.相似起点 ? `｜相似起点: ${纲.宿命镜像.相似起点}` : ''}${纲.宿命镜像.相反抉择 ? `｜相反抉择: ${纲.宿命镜像.相反抉择}` : ''}`);
    }
    const 已揭晓: string[] = [];
    for (const 项 of 纲.深层真相) {
      if (项.状态 === '已废弃') continue;
      if (项.状态 === '已揭晓') { 已揭晓.push(`${项.ID} ${项.真相}`); continue; }
      const 标 = [项.状态, 项.锁定 ? '用户锁定' : '', 项.来源 === '用户' ? '用户改过' : ''].filter(Boolean).join('·');
      lines.push(`- ${项.ID}【${标}】${项.真相}`);
      if (项.揭晓时机) lines.push(`  揭晓时机: ${项.揭晓时机}`);
      if (项.线索计划.length) lines.push(`  线索计划: ${项.线索计划.join('；')}`);
      lines.push(`  已挂伏笔: ${(挂靠[项.ID] ?? []).length ? (挂靠[项.ID] ?? []).map(n => `#${n}`).join('、') : '还没有'}`);
    }
    if (已揭晓.length) lines.push(`已揭晓(不要再当谜团写): ${已揭晓.join('；')}`);
    if (纲.人物暗线.length) lines.push('人物暗线:', ...纲.人物暗线.map(项 => `- ${项.角色ID}: ${项.暗线}`));
    lines.push(
      '用法: 新伏笔若服务于某条真相, 在伏笔上写「书纲ID」(如 "T1"), 并把「跨度」写成"长"; 每条活跃真相都应陆续挂上 2~4 条伏笔, 用不同的表面形式埋。' +
        '若 B 线关系已有新进展, 请在输出里带 "书纲":{"B线":{"谁":"...","争什么":"...","现在到哪":"最新进展"}} 同步刷新「现在到哪」, 不要一直停留在开局状态。' +
        '若 B 线或宿命镜像目前留空、且真正有分量的核心配角已登场, 请及时补齐; 若早期草稿误用了过场小角色(且用户未手改), 可在 B线/欲望 对象内附带 "修订原因":"..." 将其升级为核心角色/主线欲望。' +
        '「用户锁定 / 用户改过」的真相你不能改写, 只能往里挂伏笔、补线索计划。不需要改书纲时, 输出里可以不带「书纲」字段。',
    );
  }
  const 否决项 = Object.entries(参数.否决);
  const 活跃数 = (纲?.深层真相 ?? []).filter(活跃真相).length;
  if (否决项.length && 活跃数 < 2 && 纲?.深层真相.some(项 => 有自有键(参数.否决, 项.ID) && 项.状态 === '已废弃')) {
    lines.push(`用户否决过的真相: ${否决项.map(([ID, 原因]) => `${ID}${原因 ? `(原因: ${原因})` : ''}`).join('、')} —— 请另写一条替代它(不要换汤不换药), 已挂在旧真相下的伏笔可以改挂或自然消亡。`);
  }
  if (参数.需要生成) {
    lines.push(
      '',
      参数.请求重写 ? '【请重写书纲】用户要求整份重写。' : '【请生成书纲】这一轮请在输出里带上「书纲」字段。',
      '- 宁缺毋滥原则（极重要）: **严禁拿开局过场小角色（一次性路人、背景服务人员、过场龙套等）硬凑 B 线、宿命镜像、深层真相或人物暗线**！若真正有分量的核心配角此刻还没出场，B 线与宿命镜像宁可先写 null 留空，等核心人物登场立住后再补写。\n' +
        '- 题材基调: 一句话锚定当前角色卡的世界观时代与叙事基调（例如“现代都市悬疑·冷峻克制”“赛博朋克”“校园治愈日常”“古风写实正剧”“西幻冒险”等），后续所有施压渠道与冲突必须严守此题材，不串戏。\n' +
        '- 核心问题: 一句话, 这本书最终回答什么。\n' +
        '- 主角欲望(全剧脊梁): 「想要」必须是**具体、可失败**的目标(不是"变强", 是"把妹妹从北区带出来"——能判断成没成); 「为什么是现在」写不做的代价; 「输了失去」写最疼的那一样。\n' +
        '- B 线: 一条**不靠打架推进**的关系线(选一个真正有分量的重要配角；核心配角未出场可先写 null 留空), 「争什么」写这条线在讨论主题的两种态度(两句话各站一边); 之后每轮把「现在到哪」更新一下。\n' +
        '- 深层真相 2~3 条: 读者和主角现在都不知道、到中后段才揭开的事; 每条写「揭晓时机」(剧情节点, 如"主角第一次失去重要的人之后", 不写楼层)与「线索计划」(打算分几次、以什么表面形式埋, 2~4 条)。真相必须来自已有设定与人物的合理延伸, 不得与已公开的事实矛盾。\n' +
        '- 软肋与执念 2~4 条: 主角或核心人物真正舍不得的人、物件、誓言或底线（生活幕负责把它们写厚，事件幕/两难/背叛优先瞄准这些已有重量的锚点）。\n' +
        '- 宿命镜像(可选，未出场写 null): 选一个与主角起点/处境相似、却做出相反抉择的对照组人物（谁 / 相似起点 / 相反抉择）。\n' +
        '- 人物暗线: 每个重要配角(尤其恋爱对象)至少一条**自己的**秘密或与主角利益冲突的目标 —— 他们不是只围着主角转的人（不写过场龙套）。\n' +
        '- 不要提前在正文里揭开任何一条; 第一条线索可以从这一幕开始埋。',
    );
    if (参数.有既有剧情) {
      lines.push('- 这是已经演了一段的故事: 请**从现有伏笔、冲突与命运册反推**书纲, 让已埋的伏笔尽量挂到某条真相上(在对应伏笔上写「书纲ID」)。');
    }
    lines.push(
      '输出格式: "书纲":{"题材基调":"...","核心问题":"...","欲望":{"想要":"...","为什么是现在":"...","输了失去":"..."},"B线":{"谁":"角色ID","争什么":"...","现在到哪":"..."},"软肋与执念":["..."],"宿命镜像":{"谁":"角色ID","相似起点":"...","相反抉择":"..."},"深层真相":[{"ID":"","真相":"...","揭晓时机":"...","线索计划":["..."],"状态":"潜藏","修订原因":[]}],"人物暗线":[{"角色ID":"...","暗线":"..."}]}  (新真相 ID 留空, 由脚本签发)',
    );
  }
  return lines.join('\n');
}
