import { fetchEmbeddings, 构造向量端点 } from './api';
import type { EmbeddingApiConfig, Settings, 导演账本, 导演记忆条 } from './schema';
import { 归一引用 } from './记忆检索';
import { 推导角色定位 } from './账本数据';

export const 动态目录上限 = 250;
export const 近期保底条数 = 150;
const 向量批大小 = 8;
const 单轮补算上限 = 64;
export const 向量失败熔断阈值 = 3;
export const 向量失败冷却毫秒 = 5 * 60 * 1000;

export interface 冷却状态机 {
  读状态(): { 连续失败: number; 最后错误: string; 冷却至: number };
  在冷却中(现在?: number): boolean;
  冷却剩余秒(现在?: number): number;
  记失败(原因: string, 现在?: number): void;
  清零(): void;
}

export function 创建冷却状态机(阈值: number, 冷却毫秒: number): 冷却状态机 {
  let 连续失败 = 0, 最后错误 = '', 冷却至 = 0;
  return {
    读状态: () => ({ 连续失败, 最后错误, 冷却至 }),
    在冷却中: (现在 = Date.now()) => 连续失败 >= 阈值 && 现在 < 冷却至,
    冷却剩余秒: (现在 = Date.now()) => Math.ceil(Math.max(0, 冷却至 - 现在) / 1000),
    记失败(原因: string, 现在 = Date.now()) {
      连续失败 += 1;
      最后错误 = String(原因 ?? '').trim().slice(0, 200);
      if (连续失败 >= 阈值) 冷却至 = 现在 + 冷却毫秒;
    },
    清零() { 连续失败 = 0; 最后错误 = ''; 冷却至 = 0; },
  };
}

export function 中止请求控制器(ctrl: AbortController | null, 日志?: string): null {
  if (!ctrl) return null;
  try { ctrl.abort(); if (日志) console.info(日志); } catch {}
  return null;
}

export interface 动态召回查询 { 查询文本: string; 活跃角色?: string[]; 角色权重?: Record<string, number>; 必含编码?: Iterable<string>; }
export interface 动态目录结果 { 目录: 导演记忆条[]; 模式: '全量' | '本地BM25' | '向量混合'; 早期召回数: number; 向量命中数: number; }

export function 记忆文本指纹(text: string): string {
  const s = String(text ?? '').trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${s.length}:${(h >>> 0).toString(16)}`;
}

export function 记忆检索文本(条: 导演记忆条): string {
  const 角色 = (条.涉及角色 ?? []).join('、');
  return [条.时间跨度, 角色 ? `角色:${角色}` : '', 条.概览, 条.事实卡].filter(Boolean).join('｜');
}

export function 混合分词(text: string): string[] {
  const s = String(text ?? '').trim();
  if (!s) return [];
  const tokens: string[] = [];
  for (const m of s.matchAll(/[a-zA-Z0-9_]+/g)) {
    const w = m[0].toLowerCase();
    if (w.length >= 2 || /^\d+$/.test(w)) tokens.push(w);
  }
  for (const m of s.matchAll(/[\u4e00-\u9fff]+/g)) {
    const seg = m[0];
    if (seg.length === 1) tokens.push(seg);
    else for (let i = 0; i < seg.length - 1; i++) tokens.push(seg.slice(i, i + 2));
  }
  return tokens;
}

export function 计算BM25得分(查询词: string[], 文档词列表: string[][]): number[] {
  const N = 文档词列表.length;
  if (!N || !查询词.length) return new Array(N).fill(0);
  const 去重查询词 = [...new Set(查询词)];
  const 查询集 = new Set(去重查询词);
  const df = new Map<string, number>();
  let totalLen = 0;
  const docTfs = 文档词列表.map(words => {
    totalLen += words.length;
    const tf = new Map<string, number>();
    for (const w of words) tf.set(w, (tf.get(w) ?? 0) + 1);
    for (const w of tf.keys()) if (查询集.has(w)) df.set(w, (df.get(w) ?? 0) + 1);
    return tf;
  });
  const avgdl = totalLen / N || 1;
  return docTfs.map((tfMap, i) => {
    let score = 0;
    const dl = 文档词列表[i].length;
    for (const term of 去重查询词) {
      const tf = tfMap.get(term) ?? 0;
      if (!tf) continue;
      const nq = df.get(term) ?? 0;
      score += Math.log(1 + (N - nq + 0.5) / (nq + 0.5)) * ((tf * 2.5) / (tf + 1.5 * (0.25 + 0.75 * (dl / avgdl))));
    }
    return score;
  });
}

export function 本地相关性打分(早期列表: 导演记忆条[], 查询: 动态召回查询): Map<string, number> {
  const 结果 = new Map<string, number>();
  if (!早期列表.length) return 结果;
  const 角色权重表 = new Map<string, number>();
  for (const [原始名, 原始权] of Object.entries(查询.角色权重 ?? {})) {
    const 名 = String(原始名 ?? '').trim(), 权 = Number(原始权);
    if (名.length >= 2 && Number.isFinite(权) && 权 > 0) 角色权重表.set(名, 权);
  }
  const 活跃角色集 = new Set<string>([...(查询.活跃角色 ?? []).map(x => String(x ?? '').trim()).filter(x => x.length >= 2), ...角色权重表.keys()]);
  const 完整查询 = [String(查询.查询文本 ?? ''), [...活跃角色集].join(' ')].filter(Boolean).join('\n');
  const bm25s = 计算BM25得分(混合分词(完整查询), 早期列表.map(条 => 混合分词(记忆检索文本(条))));
  for (let i = 0; i < 早期列表.length; i++) {
    const 条 = 早期列表[i];
    const 命中权重们: number[] = [];
    for (const 角色 of 条.涉及角色 ?? []) {
      const 名 = String(角色 ?? '').trim();
      if (名.length < 2) continue;
      if (角色权重表.has(名)) 命中权重们.push(角色权重表.get(名)!);
      else if (活跃角色集.has(名) || 完整查询.includes(名)) 命中权重们.push(6.0);
    }
    命中权重们.sort((a, b) => b - a);
    结果.set(归一引用(条.编码), (bm25s[i] ?? 0) + 命中权重们.slice(0, 3).reduce((a, b) => a + b, 0));
  }
  return 结果;
}

export function 余弦相似度(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (!a || !b || !a.length || a.length !== b.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i], y = b[i]; dot += x * y; na += x * x; nb += y * y; }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function RRF融合(排名列表们: { 编码们: string[]; 权重?: number }[], k = 60): Map<string, number> {
  const 总分 = new Map<string, number>();
  for (const 路 of 排名列表们) {
    const 权重 = 路.权重 ?? 1;
    路.编码们.forEach((编码, rank) => 总分.set(编码, (总分.get(编码) ?? 0) + 权重 / (k + rank + 1)));
  }
  return 总分;
}

const 按分降序 = (列表: 导演记忆条[], 分表: Map<string, number>, 缺省 = 0) =>
  [...列表].sort((a, b) => (分表.get(归一引用(b.编码)) ?? 缺省) - (分表.get(归一引用(a.编码)) ?? 缺省) || b.结束楼层 - a.结束楼层);

export function 挑选动态索引目录(
  全量列表: 导演记忆条[], 查询?: 动态召回查询, 选项: { 上限?: number; 近期保底?: number; 向量分?: Map<string, number> } = {},
): 动态目录结果 {
  const 上限 = Math.max(1, 选项.上限 ?? 动态目录上限);
  if (全量列表.length <= 上限) return { 目录: 全量列表, 模式: '全量', 早期召回数: 0, 向量命中数: 0 };
  const 近期数 = Math.min(上限, Math.max(1, 选项.近期保底 ?? 近期保底条数));
  const 近期列表 = 全量列表.slice(-近期数);
  const 近期集 = new Set(近期列表.map(x => 归一引用(x.编码)));
  const 早期池 = 全量列表.slice(0, 全量列表.length - 近期数);
  const 剩余总名额 = Math.max(0, 上限 - 近期列表.length);
  if (!剩余总名额 || !早期池.length) return { 目录: 近期列表, 模式: '本地BM25', 早期召回数: 0, 向量命中数: 0 };

  const 必含集 = new Set([...(查询?.必含编码 ?? [])].map(归一引用).filter(n => n && !近期集.has(n)));
  const 已保底早期 = 早期池.filter(x => 必含集.has(归一引用(x.编码))).slice(-剩余总名额);
  const 已保底集 = new Set(已保底早期.map(x => 归一引用(x.编码)));
  const 动态名额 = Math.max(0, 剩余总名额 - 已保底早期.length);
  const 候选早期 = 早期池.filter(x => !已保底集.has(归一引用(x.编码)));
  const 向量分 = 选项.向量分;
  const 有向量 = !!向量分 && 向量分.size > 0;
  let 向量命中数 = 0;
  let 动态选中: 导演记忆条[] = [];

  if (动态名额 > 0 && 候选早期.length) {
    const 本地分 = 本地相关性打分(候选早期, 查询 ?? { 查询文本: '', 活跃角色: [] });
    if (有向量) {
      const 本地排 = 按分降序(候选早期.filter(x => (本地分.get(归一引用(x.编码)) ?? 0) > 0), 本地分).map(x => 归一引用(x.编码));
      const 向量排 = 按分降序(候选早期.filter(x => (向量分!.get(归一引用(x.编码)) ?? -1) > 0), 向量分!, -1).map(x => 归一引用(x.编码));
      向量命中数 = 向量排.length;
      动态选中 = 按分降序(候选早期, RRF融合([{ 编码们: 向量排, 权重: 1.15 }, { 编码们: 本地排, 权重: 1.0 }])).slice(0, 动态名额);
    } else {
      动态选中 = 按分降序(候选早期, 本地分).slice(0, 动态名额);
    }
  }

  const 合并 = [...已保底早期, ...动态选中, ...近期列表].sort((a, b) => a.结束楼层 - b.结束楼层 || a.起始楼层 - b.起始楼层 || a.编码.localeCompare(b.编码));
  return { 目录: 合并, 模式: 有向量 && 向量命中数 > 0 ? '向量混合' : '本地BM25', 早期召回数: 已保底早期.length + 动态选中.length, 向量命中数 };
}

export function 构造动态召回查询(账本: 导演账本, 最近正文 = '', 必含引用?: Iterable<string>): 动态召回查询 {
  const 角色集 = new Set<string>();
  const 角色权重: Record<string, number> = {};
  const 加角色 = (name: unknown, 权重 = 6.0) => {
    const s = String(name ?? '').trim();
    if (s.length >= 2 && 权重 > 0) { 角色集.add(s); 角色权重[s] = Math.max(角色权重[s] ?? 0, 权重); }
  };
  加角色(账本.当前视角);
  加角色(账本.续演视角);
  for (const 命 of 账本.角色命运 ?? []) {
    if ((命.状态 === '死亡' || 命.状态 === '离开') && !(命.未竟计划 ?? []).some(x => String(x ?? '').trim())) continue;
    const 定位 = 推导角色定位(命, 账本);
    if (定位 !== '过客') 加角色(命.角色ID, 定位 === '核心' ? 6.0 : 3.5);
  }
  const 片段: string[] = [];
  const 正文节选 = String(最近正文 ?? '').trim();
  if (正文节选) 片段.push(正文节选.slice(-1400));
  if (账本.章回?.主题) 片段.push(`本章主题:${账本.章回.主题}`);
  const 必含编码 = new Set<string>();
  const 加DM = (ref: unknown) => { const norm = 归一引用(ref); if (/^DM\d+$/i.test(norm)) 必含编码.add(norm); };
  for (const r of 必含引用 ?? []) 加DM(r);
  for (const 项 of 账本.待读队列 ?? []) 加DM(项.记忆引用);
  for (const 伏 of 账本.伏笔 ?? []) {
    if (伏.状态 === '已引爆' || 伏.状态 === '已消亡') continue;
    for (const r of 伏.关联角色 ?? []) 加角色(r);
    片段.push(`${伏.公开线头 || 伏.内容} ${伏.关联冲突 || ''}`.trim());
    for (const 证 of [...(伏.埋设证据 ?? []), ...(伏.中间回响 ?? [])]) 加DM(证.记忆引用);
  }
  for (const 冲 of 账本.冲突 ?? []) if (冲.阶段 !== '已收档') 片段.push(`${冲.名} ${冲.对立面} ${冲.赌注}`.trim());
  for (const 债 of 账本.因果债 ?? []) if (债.状态 === '潜伏' || 债.状态 === '反噬中') { 片段.push(`${债.名} ${债.事由} ${债.受害或见证}`.trim()); 加角色(债.受害或见证); }
  for (const 难 of 账本.两难困境 ?? []) if (难.状态 === '酝酿' || 难.状态 === '摊牌') { 片段.push(`${难.名} ${难.当事人} ${难.逼迫来源}`.trim()); 加角色(难.当事人); }
  return { 查询文本: 片段.filter(Boolean).join('\n').slice(0, 2400), 活跃角色: [...角色集], 角色权重, 必含编码 };
}

export interface 向量存储 {
  getBatch(keys: string[]): Promise<Map<string, Float32Array>>;
  putBatch(items: { key: string; vector: Float32Array; updatedAt: number }[]): Promise<void>;
  count(): Promise<number>;
  clear(): Promise<void>;
}

const IDB_NAME = 'daoyan_memory_vectors_v1';
const IDB_STORE = 'vectors';

function 建内存向量存储(): 向量存储 {
  const map = new Map<string, Float32Array>();
  return {
    async getBatch(keys) {
      const out = new Map<string, Float32Array>();
      for (const k of keys) { const v = map.get(k); if (v) out.set(k, v); }
      return out;
    },
    async putBatch(items) { for (const it of items) if (it.vector?.length) map.set(it.key, it.vector); },
    async count() { return map.size; },
    async clear() { map.clear(); },
  };
}

function 建IndexedDB向量存储(): 向量存储 {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const 降级存储 = 建内存向量存储();
  let 已告警降级 = false;
  const 打开 = (): Promise<IDBDatabase> => (dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const idb = (globalThis as any).indexedDB as IDBFactory | undefined;
      if (!idb) return reject(new Error('IndexedDB 不可用'));
      const req = idb.open(IDB_NAME, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE, { keyPath: 'key' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('打开 IndexedDB 失败'));
    } catch (err) { reject(err); }
  }).catch(err => { dbPromise = null; throw err; }));

  const 用事务 = async <T>(模式: IDBTransactionMode, 执行: (store: IDBObjectStore, tx: IDBTransaction, resolve: (v: T) => void, reject: (e: unknown) => void) => void, 降级: () => Promise<T>): Promise<T> => {
    try {
      const db = await 打开();
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 模式);
        执行(tx.objectStore(IDB_STORE), tx, resolve, reject);
      });
    } catch (err) {
      if (!已告警降级) { 已告警降级 = true; console.warn('[剧情导演·记忆向量] IndexedDB 不可用，已降级使用内存向量缓存:', err); }
      return 降级();
    }
  };
  const 等完成 = (tx: IDBTransaction, resolve: () => void, reject: (e: unknown) => void, errMsg: string) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error(errMsg));
  };
  return {
    getBatch: keys => !keys.length ? Promise.resolve(new Map()) : 用事务('readonly', (store, tx, resolve, reject) => {
      const out = new Map<string, Float32Array>();
      let pending = keys.length;
      for (const key of keys) {
        const req = store.get(key);
        req.onsuccess = () => { const vec = req.result?.vector; if (vec?.length) out.set(key, vec instanceof Float32Array ? vec : new Float32Array(vec)); if (--pending === 0) resolve(out); };
        req.onerror = () => { if (--pending === 0) resolve(out); };
      }
      tx.onerror = () => reject(tx.error ?? new Error('读取 IndexedDB 失败'));
    }, () => 降级存储.getBatch(keys)),
    putBatch: async items => {
      const 有效 = items.filter(it => it.vector?.length);
      if (!有效.length) return;
      await 用事务<void>('readwrite', (store, tx, resolve, reject) => {
        for (const it of 有效) store.put({ key: it.key, vector: it.vector, updatedAt: it.updatedAt });
        等完成(tx, resolve, reject, '写入 IndexedDB 失败');
      }, () => 降级存储.putBatch(有效));
    },
    count: () => 用事务('readonly', (store, _tx, resolve, reject) => {
      const req = store.count();
      req.onsuccess = () => resolve(Number(req.result) || 0);
      req.onerror = () => reject(req.error ?? new Error('统计 IndexedDB 失败'));
    }, () => 降级存储.count()),
    async clear() {
      await 降级存储.clear();
      await 用事务<void>('readwrite', (store, tx, resolve, reject) => { store.clear(); 等完成(tx, resolve, reject, '清空 IndexedDB 失败'); }, async () => undefined);
    },
  };
}

let 当前向量存储: 向量存储 | null = null;
const 兜底内存存储 = 建内存向量存储();
const 取向量存储 = (): 向量存储 => (当前向量存储 ??= typeof (globalThis as any).indexedDB !== 'undefined' ? 建IndexedDB向量存储() : 兜底内存存储);

export const 注入向量存储供测试 = (store: 向量存储 | null): void => { 当前向量存储 = store; };
export const 向量缓存键 = (模型: string, 条: 导演记忆条): string => `${String(模型 ?? '').trim()}::${记忆文本指纹(记忆检索文本(条))}`;
export const 读向量缓存条数 = async (): Promise<number> => { try { return await 取向量存储().count(); } catch { return 0; } };
export const 清空向量缓存 = async (): Promise<void> => { try { await 取向量存储().clear(); } catch {} };

const 向量冷却 = 创建冷却状态机(向量失败熔断阈值, 向量失败冷却毫秒);
let 向量补算进行中 = false;
let 当前补算控制器: AbortController | null = null;

export const 中止向量补算 = (原因 = '已取消'): void => {
  当前补算控制器 = 中止请求控制器(当前补算控制器, `[剧情导演·记忆向量] 已中止在途向量补算（${原因}）`);
};

export interface 向量运行状态 { 连续失败: number; 冷却中: boolean; 冷却剩余秒: number; 最后错误: string; 补算中: boolean; }

export function 读向量运行状态(现在 = Date.now()): 向量运行状态 {
  const s = 向量冷却.读状态(), 剩余秒 = 向量冷却.冷却剩余秒(现在);
  return { 连续失败: s.连续失败, 冷却中: 剩余秒 > 0, 冷却剩余秒: 剩余秒, 最后错误: s.最后错误, 补算中: 向量补算进行中 };
}

export function 重置向量失败状态(): void { 中止向量补算('重置向量状态'); 向量冷却.清零(); }
const 向量配置可用 = (v: EmbeddingApiConfig | undefined): boolean => Boolean(v?.启用 && 构造向量端点(v.地址) && String(v.模型 ?? '').trim());
export const 向量接口已启用 = (设置: Pick<Settings, '向量接口'>): boolean => 向量配置可用(设置.向量接口);

export type 向量请求器 = (texts: string[], config: Pick<EmbeddingApiConfig, '地址' | '密钥' | '模型' | '超时毫秒'>, options?: { signal?: AbortSignal }) => Promise<number[][]>;

export async function 后台补算记忆向量(
  条目们: 导演记忆条[], 配置: EmbeddingApiConfig, 选项: { 请求器?: 向量请求器; 放宽上限?: boolean; 忽略失败计数?: boolean } = {},
): Promise<number> {
  if (!向量配置可用(配置) || 向量补算进行中 || 读向量运行状态().冷却中 || !条目们.length) return 0;
  const controller = new AbortController();
  当前补算控制器 = controller;
  向量补算进行中 = true;
  let 新增数 = 0;
  try {
    const store = 取向量存储();
    const 键们 = 条目们.map(条 => 向量缓存键(配置.模型, 条));
    const 已有 = await store.getBatch(键们);
    if (controller.signal.aborted) return 0;
    const 缺失 = 条目们.map((条, i) => ({ 条, key: 键们[i] })).filter(x => !已有.has(x.key));
    if (!缺失.length) return 0;
    const 本轮待补 = 选项.放宽上限 ? 缺失 : 缺失.slice(-单轮补算上限);
    const 请求 = 选项.请求器 ?? ((texts, cfg, reqOpts) => fetchEmbeddings(texts, cfg, { 超时覆盖毫秒: Math.max(Number(cfg.超时毫秒) || 15000, 25000), signal: reqOpts?.signal }));
    for (let i = 0; i < 本轮待补.length; i += 向量批大小) {
      if (controller.signal.aborted || 读向量运行状态().冷却中) break;
      const 批 = 本轮待补.slice(i, i + 向量批大小);
      try {
        const vecs = await 请求(批.map(x => 记忆检索文本(x.条)), 配置, { signal: controller.signal });
        if (controller.signal.aborted) break;
        const now = Date.now();
        const 有效项们 = 批
          .map((x, idx) => ({ key: x.key, vec: Array.isArray(vecs) ? vecs[idx] : undefined }))
          .filter((x): x is { key: string; vec: number[] } => Array.isArray(x.vec) && x.vec.length > 0)
          .map(x => ({ key: x.key, vector: Float32Array.from(x.vec), updatedAt: now }));
        if (!有效项们.length) throw new Error('向量接口未返回有效向量');
        await store.putBatch(有效项们);
        向量冷却.清零();
        新增数 += 有效项们.length;
      } catch (error) {
        if (controller.signal.aborted) break;
        const msg = error instanceof Error ? error.message : String(error);
        if (!选项.忽略失败计数) 向量冷却.记失败(msg);
        console.warn('[剧情导演·记忆向量] 后台补算失败（已自动保留 BM25 兜底）:', msg);
        break;
      }
    }
    if (新增数 > 0) console.info(`[剧情导演·记忆向量] 已缓存 ${新增数} 条记忆向量（模型=${配置.模型}）`);
    return 新增数;
  } catch (error) {
    console.warn('[剧情导演·记忆向量] 读取/写入向量缓存失败:', error);
    return 新增数;
  } finally {
    if (当前补算控制器 === controller) 当前补算控制器 = null;
    向量补算进行中 = false;
  }
}

export async function 计算早期向量相似度(
  早期列表: 导演记忆条[], 查询文本: string, 配置: EmbeddingApiConfig | undefined, 选项: { 请求器?: 向量请求器 } = {},
): Promise<Map<string, number>> {
  const 空 = new Map<string, number>();
  if (!向量配置可用(配置) || !早期列表.length || !String(查询文本 ?? '').trim() || 读向量运行状态().冷却中) return 空;
  try {
    const 键们 = 早期列表.map(条 => 向量缓存键(配置!.模型, 条));
    const 已缓存 = await 取向量存储().getBatch(键们);
    const 缺失条目 = 早期列表.filter((_, i) => !已缓存.has(键们[i]));
    if (缺失条目.length) void 后台补算记忆向量(缺失条目, 配置!, { ...选项, 忽略失败计数: 已缓存.size > 0 });
    if (!已缓存.size) return 空;
    const 请求 = 选项.请求器 ?? ((texts, cfg) => fetchEmbeddings(texts, cfg));
    const [queryVecRaw] = await 请求([String(查询文本).slice(0, 2000)], 配置!);
    if (!Array.isArray(queryVecRaw) || !queryVecRaw.length) throw new Error('查询向量返回为空');
    const queryVec = Float32Array.from(queryVecRaw);
    向量冷却.清零();
    const 分表 = new Map<string, number>();
    早期列表.forEach((条, i) => { const vec = 已缓存.get(键们[i]); if (vec) 分表.set(归一引用(条.编码), 余弦相似度(queryVec, vec)); });
    return 分表;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    向量冷却.记失败(msg);
    console.warn('[剧情导演·记忆向量] 向量召回失败，本轮已自动退回本地 BM25:', msg);
    return 空;
  }
}
