// 剧情导演 · 内置记忆动态召回（本地角色+中文 BM25 / 可选 Embedding 向量 RRF 混合 + IndexedDB 独立缓存）
// ---------------------------------------------------------------------------
// 为什么要有它（P8r，2026-12-02）：
//   1. 内置记忆本体全量保留（DM0001 永不删除），但每轮喂给导演的索引目录封顶 250 条；
//   2. 当总记忆 > 250 条时，如果只静态截取最近 250 条，早期未挂伏笔的旧记忆就会彻底滑出导演视野；
//   3. 这里用「最近 150 条保底 + 账本已引用早期 DM 保底 + 早期池动态召回 ~100 条」组装 250 条目录，
//      最终仍按时间顺序排给导演：
//      - 零配置默认走「角色精确命中加权 + 中文 2-gram BM25」纯本地动态召回（毫秒级、零 API 成本）；
//      - 配了可选 Embedding 向量接口时，额外计算查询向量并与本地 BM25 做 RRF 融合，超时/失败秒退本地；
//      - 向量按「模型名 + 内容指纹」独立缓存在浏览器 IndexedDB，绝不进聊天 JSON 与楼层快照。
import { fetchEmbeddings, 构造向量端点 } from './api';
import type { EmbeddingApiConfig, Settings, 导演账本, 导演记忆条 } from './schema';
import { 归一引用 } from './记忆检索';
import { 推导角色定位 } from './账本数据';

/** 喂给导演的索引目录展示上限（与 ACU 蓝灯 250 条同口径） */
export const 动态目录上限 = 250;
/** 总量超过 250 条时，保底保留的最新条数（保证近因与时间线不断层） */
export const 近期保底条数 = 150;
/** 单次后台向量补算的批大小（兼顾 4096 维大模型如 Qwen3-Embedding-8B 的响应体积与耗时） */
const 向量批大小 = 8;
/** 单轮后台补算最多处理的条目数（防止中途开启时一次打爆中转站速率限制） */
const 单轮补算上限 = 64;
/** 向量接口连续失败多少次进入冷却熔断 */
export const 向量失败熔断阈值 = 3;
/** 向量接口熔断冷却时长（5 分钟） */
export const 向量失败冷却毫秒 = 5 * 60 * 1000;

export interface 动态召回查询 {
  /** 本轮当前剧情 + 活跃账本摘要拼接的查询文本 */
  查询文本: string;
  /** 当前在场或活跃的角色名列表（与 DM.涉及角色 做精确命中加权） */
  活跃角色?: string[];
  /** 按角色定位分档的精确命中权重（核心 6.0 / 配角 3.5；未提供时沿用 活跃角色 默认 6.0） */
  角色权重?: Record<string, number>;
  /** 账本中已登记的 DM 引用（若落在早期池中，优先保底进目录） */
  必含编码?: Iterable<string>;
}

export interface 动态目录结果 {
  目录: 导演记忆条[];
  模式: '全量' | '本地BM25' | '向量混合';
  早期召回数: number;
  向量命中数: number;
}

// ---------------------------------------------------------------------------
// 纯本地分词 + Okapi BM25 + 角色精确匹配 + RRF 融合（全部纯函数，可脱离浏览器单测）
// ---------------------------------------------------------------------------

/** 轻量稳定内容指纹（FNV-1a 32位），用于向量缓存内容寻址 */
export function 记忆文本指纹(text: string): string {
  const s = String(text ?? '').trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${s.length}:${(h >>> 0).toString(16)}`;
}

/** 构造用于向量化与指纹计算的规范文本（含时间、角色、概览与完整事实卡） */
export function 记忆检索文本(条: 导演记忆条): string {
  const 角色 = (条.涉及角色 ?? []).join('、');
  return [条.时间跨度, 角色 ? `角色:${角色}` : '', 条.概览, 条.事实卡].filter(Boolean).join('｜');
}

/**
 * 轻量中英混合分词：
 *   - 连续汉字切 2-gram（单字保留原字），天然覆盖中文冷门人名/地名/物件名，无需词典；
 *   - 连续字母数字小写后作为整词（覆盖编号/英文名/硬数字）。
 */
export function 混合分词(text: string): string[] {
  const s = String(text ?? '').trim();
  if (!s) return [];
  const tokens: string[] = [];
  // 1) 英文/数字词（≥2 字符，或独立数字）
  for (const m of s.matchAll(/[a-zA-Z0-9_]+/g)) {
    const w = m[0].toLowerCase();
    if (w.length >= 2 || /^\d+$/.test(w)) tokens.push(w);
  }
  // 2) 连续中文片断 → 2-gram
  for (const m of s.matchAll(/[\u4e00-\u9fff]+/g)) {
    const seg = m[0];
    if (seg.length === 1) {
      tokens.push(seg);
    } else {
      for (let i = 0; i < seg.length - 1; i++) {
        tokens.push(seg.slice(i, i + 2));
      }
    }
  }
  return tokens;
}

/** 标准 Okapi BM25 打分（k1=1.5, b=0.75） */
export function 计算BM25得分(查询词: string[], 文档词列表: string[][]): number[] {
  const N = 文档词列表.length;
  if (N === 0 || 查询词.length === 0) return new Array(N).fill(0);

  const 去重查询词 = [...new Set(查询词)];
  const df = new Map<string, number>();
  const docLens: number[] = new Array(N);
  const docTfs: Map<string, number>[] = new Array(N);
  let totalLen = 0;

  for (let i = 0; i < N; i++) {
    const words = 文档词列表[i];
    docLens[i] = words.length;
    totalLen += words.length;
    const tf = new Map<string, number>();
    for (const w of words) tf.set(w, (tf.get(w) ?? 0) + 1);
    docTfs[i] = tf;
    for (const w of tf.keys()) {
      if (去重查询词.includes(w)) df.set(w, (df.get(w) ?? 0) + 1);
    }
  }

  const avgdl = totalLen / N || 1;
  const k1 = 1.5;
  const b = 0.75;
  const scores: number[] = new Array(N).fill(0);

  for (let i = 0; i < N; i++) {
    const tfMap = docTfs[i];
    const dl = docLens[i];
    let score = 0;
    for (const term of 去重查询词) {
      const tf = tfMap.get(term) ?? 0;
      if (tf === 0) continue;
      const nq = df.get(term) ?? 0;
      const idf = Math.log(1 + (N - nq + 0.5) / (nq + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / avgdl))));
    }
    scores[i] = score;
  }
  return scores;
}

/**
 * 纯本地相关性打分：中文 2-gram BM25 + 涉及角色精确命中加权。
 * 在小说/跑团场景中，人名精确重合往往是最强回调信号，直接给显著加分。
 */
export function 本地相关性打分(早期列表: 导演记忆条[], 查询: 动态召回查询): Map<string, number> {
  const 结果 = new Map<string, number>();
  if (早期列表.length === 0) return 结果;

  const 角色权重表 = new Map<string, number>();
  if (查询.角色权重) {
    for (const [原始名, 原始权] of Object.entries(查询.角色权重)) {
      const 名 = String(原始名 ?? '').trim();
      const 权 = Number(原始权);
      if (名.length >= 2 && Number.isFinite(权) && 权 > 0) {
        角色权重表.set(名, 权);
      }
    }
  }
  const 活跃角色集 = new Set<string>([
    ...(查询.活跃角色 ?? []).map(x => String(x ?? '').trim()).filter(x => x.length >= 2),
    ...角色权重表.keys(),
  ]);
  const 完整查询 = [String(查询.查询文本 ?? ''), [...活跃角色集].join(' ')].filter(Boolean).join('\n');
  const 查询词 = 混合分词(完整查询);
  const 文档词列表 = 早期列表.map(条 => 混合分词(记忆检索文本(条)));
  const bm25s = 计算BM25得分(查询词, 文档词列表);

  for (let i = 0; i < 早期列表.length; i++) {
    const 条 = 早期列表[i];
    let 分 = bm25s[i] ?? 0;
    // 涉及角色精确命中加权（优先按 角色权重 表分档赋权；未指定时命中活跃角色或查询正文按 6.0 计，最多取前 3 名）
    const 命中权重们: number[] = [];
    for (const 角色 of 条.涉及角色 ?? []) {
      const 名 = String(角色 ?? '').trim();
      if (名.length < 2) continue;
      if (角色权重表.has(名)) {
        命中权重们.push(角色权重表.get(名)!);
      } else if (活跃角色集.has(名) || 完整查询.includes(名)) {
        命中权重们.push(6.0);
      }
    }
    if (命中权重们.length > 0) {
      命中权重们.sort((a, b) => b - a);
      for (const 权 of 命中权重们.slice(0, 3)) 分 += 权;
    }
    结果.set(归一引用(条.编码), 分);
  }
  return 结果;
}

/** 余弦相似度（维度不匹配或零向量返回 0） */
export function 余弦相似度(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

/** RRF（Reciprocal Rank Fusion）倒数排名融合 */
export function RRF融合(
  排名列表们: { 编码们: string[]; 权重?: number }[],
  k = 60,
): Map<string, number> {
  const 总分 = new Map<string, number>();
  for (const 路 of 排名列表们) {
    const 权重 = 路.权重 ?? 1;
    for (let rank = 0; rank < 路.编码们.length; rank++) {
      const 编码 = 路.编码们[rank];
      总分.set(编码, (总分.get(编码) ?? 0) + 权重 / (k + rank + 1));
    }
  }
  return 总分;
}

/**
 * 从全量内置记忆中动态挑选最多 250 条索引目录（纯函数）：
 *   - 总量 ≤ 上限：全量返回（模式='全量'）；
 *   - 总量 > 上限：
 *       1) 最近 150 条保底；
 *       2) 账本已引用的早期 DM 保底；
 *       3) 剩余名额（~100 条）从早期池按「本地角色+BM25」或「向量 + 本地 RRF 混合」动态召回；
 *       4) 全部合并去重后，按时间/楼层升序排好给导演。
 */
export function 挑选动态索引目录(
  全量列表: 导演记忆条[],
  查询?: 动态召回查询,
  选项: {
    上限?: number;
    近期保底?: number;
    向量分?: Map<string, number>;
  } = {},
): 动态目录结果 {
  const 上限 = Math.max(1, 选项.上限 ?? 动态目录上限);
  if (全量列表.length <= 上限) {
    return { 目录: 全量列表, 模式: '全量', 早期召回数: 0, 向量命中数: 0 };
  }

  const 近期数 = Math.min(上限, Math.max(1, 选项.近期保底 ?? 近期保底条数));
  const 近期列表 = 全量列表.slice(-近期数);
  const 近期集 = new Set(近期列表.map(x => 归一引用(x.编码)));
  const 早期池 = 全量列表.slice(0, 全量列表.length - 近期数);

  const 剩余总名额 = Math.max(0, 上限 - 近期列表.length);
  if (剩余总名额 === 0 || 早期池.length === 0) {
    return { 目录: 近期列表, 模式: '本地BM25', 早期召回数: 0, 向量命中数: 0 };
  }

  // 1) 账本已引用的早期 DM 优先保底
  const 必含集 = new Set<string>();
  if (查询?.必含编码) {
    for (const ref of 查询.必含编码) {
      const norm = 归一引用(ref);
      if (norm && !近期集.has(norm)) 必含集.add(norm);
    }
  }
  const 已保底早期 = 早期池.filter(x => 必含集.has(归一引用(x.编码))).slice(-剩余总名额);
  const 已保底集 = new Set(已保底早期.map(x => 归一引用(x.编码)));

  const 动态名额 = Math.max(0, 剩余总名额 - 已保底早期.length);
  const 候选早期 = 早期池.filter(x => !已保底集.has(归一引用(x.编码)));

  const 向量分 = 选项.向量分;
  const 有向量 = !!向量分 && 向量分.size > 0;
  let 向量命中数 = 0;

  let 动态选中: 导演记忆条[] = [];
  if (动态名额 > 0 && 候选早期.length > 0) {
    const 有效查询: 动态召回查询 = 查询 ?? { 查询文本: '', 活跃角色: [] };
    const 本地分 = 本地相关性打分(候选早期, 有效查询);

    if (有向量) {
      const 本地排 = [...候选早期]
        .filter(x => (本地分.get(归一引用(x.编码)) ?? 0) > 0)
        .sort(
          (a, b) =>
            (本地分.get(归一引用(b.编码)) ?? 0) - (本地分.get(归一引用(a.编码)) ?? 0) ||
            b.结束楼层 - a.结束楼层,
        )
        .map(x => 归一引用(x.编码));

      const 向量排 = [...候选早期]
        .filter(x => (向量分!.get(归一引用(x.编码)) ?? -1) > 0)
        .sort(
          (a, b) =>
            (向量分!.get(归一引用(b.编码)) ?? -1) - (向量分!.get(归一引用(a.编码)) ?? -1) ||
            b.结束楼层 - a.结束楼层,
        )
        .map(x => 归一引用(x.编码));

      向量命中数 = 向量排.length;
      const 融合分 = RRF融合([
        { 编码们: 向量排, 权重: 1.15 },
        { 编码们: 本地排, 权重: 1.0 },
      ]);
      动态选中 = [...候选早期]
        .sort((a, b) => {
          const sa = 融合分.get(归一引用(a.编码)) ?? 0;
          const sb = 融合分.get(归一引用(b.编码)) ?? 0;
          if (sb !== sa) return sb - sa;
          return b.结束楼层 - a.结束楼层;
        })
        .slice(0, 动态名额);
    } else {
      动态选中 = [...候选早期]
        .sort((a, b) => {
          const sa = 本地分.get(归一引用(a.编码)) ?? 0;
          const sb = 本地分.get(归一引用(b.编码)) ?? 0;
          if (sb !== sa) return sb - sa;
          return b.结束楼层 - a.结束楼层;
        })
        .slice(0, 动态名额);
    }
  }

  // 合并近期保底 + 必含早期 + 动态选中，按时间升序还原给导演
  const 合并 = [...已保底早期, ...动态选中, ...近期列表];
  合并.sort((a, b) => a.结束楼层 - b.结束楼层 || a.起始楼层 - b.起始楼层 || a.编码.localeCompare(b.编码));

  return {
    目录: 合并,
    模式: 有向量 && 向量命中数 > 0 ? '向量混合' : '本地BM25',
    早期召回数: 已保底早期.length + 动态选中.length,
    向量命中数,
  };
}

/** 从当前账本与最近正文提取本轮动态召回所需的查询文本、活跃角色与已引用 DM 编码 */
export function 构造动态召回查询(
  账本: 导演账本,
  最近正文 = '',
  必含引用?: Iterable<string>,
): 动态召回查询 {
  const 角色集 = new Set<string>();
  const 角色权重: Record<string, number> = {};
  const 加角色 = (name: unknown, 权重 = 6.0) => {
    const s = String(name ?? '').trim();
    if (s.length < 2 || 权重 <= 0) return;
    角色集.add(s);
    角色权重[s] = Math.max(角色权重[s] ?? 0, 权重);
  };
  加角色(账本.当前视角, 6.0);
  加角色(账本.续演视角, 6.0);
  for (const 命 of 账本.角色命运 ?? []) {
    const 需召回 =
      (命.状态 !== '死亡' && 命.状态 !== '离开') ||
      (命.未竟计划 ?? []).some(x => String(x ?? '').trim());
    if (!需召回) continue;
    const 定位 = 推导角色定位(命, 账本);
    if (定位 === '过客') continue;
    加角色(命.角色ID, 定位 === '核心' ? 6.0 : 3.5);
  }
  for (const 伏 of 账本.伏笔 ?? []) {
    if (伏.状态 === '已引爆' || 伏.状态 === '已消亡') continue;
    for (const r of 伏.关联角色 ?? []) 加角色(r);
  }

  const 片段: string[] = [];
  const 正文节选 = String(最近正文 ?? '').trim();
  if (正文节选) 片段.push(正文节选.slice(-1400));
  if (账本.章回?.主题) 片段.push(`本章主题:${账本.章回.主题}`);
  for (const 伏 of 账本.伏笔 ?? []) {
    if (伏.状态 === '已引爆' || 伏.状态 === '已消亡') continue;
    片段.push(`${伏.公开线头 || 伏.内容} ${伏.关联冲突 || ''}`.trim());
  }
  for (const 冲 of 账本.冲突 ?? []) {
    if (冲.阶段 === '已收档') continue;
    片段.push(`${冲.名} ${冲.对立面} ${冲.赌注}`.trim());
  }
  for (const 债 of 账本.因果债 ?? []) {
    if (债.状态 === '潜伏' || 债.状态 === '反噬中') {
      片段.push(`${债.名} ${债.事由} ${债.受害或见证}`.trim());
      加角色(债.受害或见证);
    }
  }
  for (const 难 of 账本.两难困境 ?? []) {
    if (难.状态 === '酝酿' || 难.状态 === '摊牌') {
      片段.push(`${难.名} ${难.当事人} ${难.逼迫来源}`.trim());
      加角色(难.当事人);
    }
  }

  const 必含编码 = new Set<string>();
  if (必含引用) {
    for (const r of 必含引用) {
      const norm = 归一引用(r);
      if (/^DM\d+$/i.test(norm)) 必含编码.add(norm);
    }
  }
  for (const 项 of 账本.待读队列 ?? []) {
    const norm = 归一引用(项.记忆引用);
    if (/^DM\d+$/i.test(norm)) 必含编码.add(norm);
  }
  for (const 伏 of 账本.伏笔 ?? []) {
    if (伏.状态 === '已引爆' || 伏.状态 === '已消亡') continue;
    for (const 证 of [...(伏.埋设证据 ?? []), ...(伏.中间回响 ?? [])]) {
      const norm = 归一引用(证.记忆引用);
      if (/^DM\d+$/i.test(norm)) 必含编码.add(norm);
    }
  }

  return {
    查询文本: 片段.filter(Boolean).join('\n').slice(0, 2400),
    活跃角色: [...角色集],
    角色权重,
    必含编码,
  };
}

// ---------------------------------------------------------------------------
// 向量独立存储（浏览器 IndexedDB，绝不写进酒馆聊天 JSON / 楼层快照；无 IDB 环境自动降级内存）
// ---------------------------------------------------------------------------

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
      for (const k of keys) {
        const v = map.get(k);
        if (v) out.set(k, v);
      }
      return out;
    },
    async putBatch(items) {
      for (const it of items) {
        if (it.vector && it.vector.length > 0) map.set(it.key, it.vector);
      }
    },
    async count() {
      return map.size;
    },
    async clear() {
      map.clear();
    },
  };
}

function 建IndexedDB向量存储(): 向量存储 {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const 降级存储 = 建内存向量存储();
  let 已告警降级 = false;
  const 告警降级 = (err: unknown) => {
    if (已告警降级) return;
    已告警降级 = true;
    console.warn('[剧情导演·记忆向量] IndexedDB 不可用，已降级使用内存向量缓存:', err);
  };

  const 打开 = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise;
    const p = new Promise<IDBDatabase>((resolve, reject) => {
      try {
        const idb = (globalThis as any).indexedDB as IDBFactory | undefined;
        if (!idb) {
          reject(new Error('IndexedDB 不可用'));
          return;
        }
        const req = idb.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('打开 IndexedDB 失败'));
      } catch (err) {
        reject(err);
      }
    }).catch(err => {
      dbPromise = null;
      throw err;
    });
    dbPromise = p;
    return p;
  };

  return {
    async getBatch(keys) {
      const out = new Map<string, Float32Array>();
      if (keys.length === 0) return out;
      let db: IDBDatabase;
      try {
        db = await 打开();
      } catch (err) {
        告警降级(err);
        return await 降级存储.getBatch(keys);
      }
      try {
        return await new Promise<Map<string, Float32Array>>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const store = tx.objectStore(IDB_STORE);
          let pending = keys.length;
          for (const key of keys) {
            const req = store.get(key);
            req.onsuccess = () => {
              const rec = req.result;
              if (rec?.vector && rec.vector.length > 0) {
                out.set(
                  key,
                  rec.vector instanceof Float32Array ? rec.vector : new Float32Array(rec.vector),
                );
              }
              pending -= 1;
              if (pending === 0) resolve(out);
            };
            req.onerror = () => {
              pending -= 1;
              if (pending === 0) resolve(out);
            };
          }
          tx.onerror = () => reject(tx.error ?? new Error('读取 IndexedDB 失败'));
        });
      } catch (err) {
        告警降级(err);
        return await 降级存储.getBatch(keys);
      }
    },
    async putBatch(items) {
      const 有效 = items.filter(it => it.vector && it.vector.length > 0);
      if (有效.length === 0) return;
      let db: IDBDatabase;
      try {
        db = await 打开();
      } catch (err) {
        告警降级(err);
        await 降级存储.putBatch(有效);
        return;
      }
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          const store = tx.objectStore(IDB_STORE);
          for (const it of 有效) {
            store.put({ key: it.key, vector: it.vector, updatedAt: it.updatedAt });
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('写入 IndexedDB 失败'));
        });
      } catch (err) {
        告警降级(err);
        await 降级存储.putBatch(有效);
      }
    },
    async count() {
      try {
        const db = await 打开();
        return await new Promise<number>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, 'readonly');
          const req = tx.objectStore(IDB_STORE).count();
          req.onsuccess = () => resolve(Number(req.result) || 0);
          req.onerror = () => reject(req.error ?? new Error('统计 IndexedDB 失败'));
        });
      } catch (err) {
        告警降级(err);
        return await 降级存储.count();
      }
    },
    async clear() {
      await 降级存储.clear();
      try {
        const db = await 打开();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('清空 IndexedDB 失败'));
        });
      } catch (err) {
        告警降级(err);
      }
    },
  };
}

let 当前向量存储: 向量存储 | null = null;
const 兜底内存存储 = 建内存向量存储();

function 取向量存储(): 向量存储 {
  if (当前向量存储) return 当前向量存储;
  if (typeof (globalThis as any).indexedDB !== 'undefined') {
    当前向量存储 = 建IndexedDB向量存储();
  } else {
    当前向量存储 = 兜底内存存储;
  }
  return 当前向量存储;
}

/** 仅供单测注入内存存储，免触真实 IndexedDB */
export function 注入向量存储供测试(store: 向量存储 | null): void {
  当前向量存储 = store;
}

/** 内容寻址键：`模型名::文本指纹`（切模型或改内容自动失效；开分支自动复用零重算） */
export function 向量缓存键(模型: string, 条: 导演记忆条): string {
  return `${String(模型 ?? '').trim()}::${记忆文本指纹(记忆检索文本(条))}`;
}

export async function 读向量缓存条数(): Promise<number> {
  try {
    return await 取向量存储().count();
  } catch {
    return 0;
  }
}

export async function 清空向量缓存(): Promise<void> {
  try {
    await 取向量存储().clear();
  } catch {
    // 忽略
  }
}

// ---------------------------------------------------------------------------
// 向量接口运行态（熔断冷却 + 后台补算锁）
// ---------------------------------------------------------------------------

let 向量连败次数 = 0;
let 向量冷却截止 = 0;
let 向量最后错误 = '';
let 向量补算进行中 = false;
let 当前补算控制器: AbortController | null = null;

function 清零向量失败计数(): void {
  向量连败次数 = 0;
  向量冷却截止 = 0;
  向量最后错误 = '';
}

/** 中止当前在途的后台记忆向量补算（切聊天 / 重置向量状态时调用，平稳退出不计失败熔断） */
export function 中止向量补算(原因 = '已取消'): void {
  if (当前补算控制器) {
    try {
      当前补算控制器.abort();
      console.info(`[剧情导演·记忆向量] 已中止在途向量补算（${原因}）`);
    } catch {
      // 忽略
    }
    当前补算控制器 = null;
  }
}

export interface 向量运行状态 {
  连续失败: number;
  冷却中: boolean;
  冷却剩余秒: number;
  最后错误: string;
  补算中: boolean;
}

export function 读向量运行状态(现在 = Date.now()): 向量运行状态 {
  const 剩余 = Math.max(0, 向量冷却截止 - 现在);
  return {
    连续失败: 向量连败次数,
    冷却中: 剩余 > 0,
    冷却剩余秒: Math.ceil(剩余 / 1000),
    最后错误: 向量最后错误,
    补算中: 向量补算进行中,
  };
}

export function 重置向量失败状态(): void {
  中止向量补算('重置向量状态');
  清零向量失败计数();
}

function 记向量失败(原因: string): void {
  向量连败次数 += 1;
  向量最后错误 = String(原因 ?? '').slice(0, 200);
  if (向量连败次数 >= 向量失败熔断阈值) {
    向量冷却截止 = Date.now() + 向量失败冷却毫秒;
  }
}

/** 判断向量接口是否已启用且配置齐备 */
export function 向量接口已启用(设置: Pick<Settings, '向量接口'>): boolean {
  const v = 设置.向量接口;
  if (!v?.启用) return false;
  return !!构造向量端点(v.地址) && !!String(v.模型 ?? '').trim();
}

export type 向量请求器 = (
  texts: string[],
  config: Pick<EmbeddingApiConfig, '地址' | '密钥' | '模型' | '超时毫秒'>,
  options?: { signal?: AbortSignal },
) => Promise<number[][]>;

/**
 * 后台分批为尚未缓存向量的 DM 条目计算并存入 IndexedDB（fire-and-forget，绝不阻塞主流程）。
 */
export async function 后台补算记忆向量(
  条目们: 导演记忆条[],
  配置: EmbeddingApiConfig,
  选项: { 请求器?: 向量请求器; 放宽上限?: boolean; 忽略失败计数?: boolean } = {},
): Promise<number> {
  if (!配置?.启用 || !构造向量端点(配置.地址) || !String(配置.模型 ?? '').trim()) return 0;
  if (向量补算进行中 || 读向量运行状态().冷却中 || 条目们.length === 0) return 0;

  const controller = new AbortController();
  当前补算控制器 = controller;
  向量补算进行中 = true;
  let 新增数 = 0;
  try {
    const store = 取向量存储();
    const 键们 = 条目们.map(条 => 向量缓存键(配置.模型, 条));
    const 已有 = await store.getBatch(键们);
    if (controller.signal.aborted) return 0;
    const 缺失: { 条: 导演记忆条; key: string }[] = [];
    for (let i = 0; i < 条目们.length; i++) {
      if (!已有.has(键们[i])) 缺失.push({ 条: 条目们[i], key: 键们[i] });
    }
    if (缺失.length === 0) return 0;

    // 自动补算单轮最多补 单轮补算上限 条防限流；手动历史补压传 放宽上限=true 时按批全量补齐
    const 本轮待补 = 选项.放宽上限 ? 缺失 : 缺失.slice(-单轮补算上限);
    const 请求 =
      选项.请求器 ??
      ((texts, cfg, reqOpts) =>
        fetchEmbeddings(texts, cfg, {
          超时覆盖毫秒: Math.max(Number(cfg.超时毫秒) || 15000, 25000),
          signal: reqOpts?.signal,
        }));

    for (let i = 0; i < 本轮待补.length; i += 向量批大小) {
      if (controller.signal.aborted || 读向量运行状态().冷却中) break;
      const 批 = 本轮待补.slice(i, i + 向量批大小);
      const texts = 批.map(x => 记忆检索文本(x.条));
      try {
        const vecs = await 请求(texts, 配置, { signal: controller.signal });
        if (controller.signal.aborted) break;
        const now = Date.now();
        const 有效项们: { key: string; vector: Float32Array; updatedAt: number }[] = [];
        for (let idx = 0; idx < 批.length; idx++) {
          const 原始向量 = Array.isArray(vecs) ? vecs[idx] : undefined;
          if (!Array.isArray(原始向量) || 原始向量.length === 0) continue;
          有效项们.push({
            key: 批[idx].key,
            vector: Float32Array.from(原始向量),
            updatedAt: now,
          });
        }
        if (有效项们.length === 0) {
          throw new Error('向量接口未返回有效向量');
        }
        await store.putBatch(有效项们);
        清零向量失败计数();
        新增数 += 有效项们.length;
      } catch (error) {
        if (controller.signal.aborted) break;
        const msg = error instanceof Error ? error.message : String(error);
        if (!选项.忽略失败计数) 记向量失败(msg);
        console.warn(`[剧情导演·记忆向量] 后台补算失败（已自动保留 BM25 兜底）:`, msg);
        break;
      }
    }
    if (新增数 > 0) {
      console.info(`[剧情导演·记忆向量] 已缓存 ${新增数} 条记忆向量（模型=${配置.模型}）`);
    }
    return 新增数;
  } catch (error) {
    console.warn('[剧情导演·记忆向量] 读取/写入向量缓存失败:', error);
    return 新增数;
  } finally {
    if (当前补算控制器 === controller) 当前补算控制器 = null;
    向量补算进行中 = false;
  }
}

/**
 * 计算当前查询与早期 DM 列表的向量余弦相似度表：
 *   - 未启用向量接口、查询为空、或在熔断冷却期内 → 立刻返回空 Map（零请求，无缝走纯本地 BM25）；
 *   - 读 IndexedDB 缓存；若命中 >=1 条，只发 1 次查询向量请求并算余弦相似度；
 *   - 若发现有早期 DM 还没算过向量，后台异步补算（不阻塞本轮）；
 *   - 任意错误/超时秒级吞掉并记录熔断，绝不拖慢或打断导演主流程。
 */
export async function 计算早期向量相似度(
  早期列表: 导演记忆条[],
  查询文本: string,
  配置: EmbeddingApiConfig | undefined,
  选项: { 请求器?: 向量请求器 } = {},
): Promise<Map<string, number>> {
  const 空 = new Map<string, number>();
  if (!配置?.启用 || !构造向量端点(配置.地址) || !String(配置.模型 ?? '').trim()) return 空;
  if (早期列表.length === 0 || !String(查询文本 ?? '').trim()) return 空;
  if (读向量运行状态().冷却中) return 空;

  try {
    const store = 取向量存储();
    const 键们 = 早期列表.map(条 => 向量缓存键(配置.模型, 条));
    const 已缓存 = await store.getBatch(键们);

    const 缺失条目: 导演记忆条[] = [];
    for (let i = 0; i < 早期列表.length; i++) {
      if (!已缓存.has(键们[i])) 缺失条目.push(早期列表[i]);
    }
    // 有未向量化的老条目 → 后台静默补算，本轮不等它（若本轮还会发查询向量请求，顺带补算不重复累加熔断计数）
    if (缺失条目.length > 0) {
      void 后台补算记忆向量(缺失条目, 配置, { ...选项, 忽略失败计数: 已缓存.size > 0 });
    }
    if (已缓存.size === 0) return 空;

    const 请求 = 选项.请求器 ?? ((texts, cfg) => fetchEmbeddings(texts, cfg));
    const [queryVecRaw] = await 请求([String(查询文本).slice(0, 2000)], 配置);
    if (!Array.isArray(queryVecRaw) || queryVecRaw.length === 0) {
      throw new Error('查询向量返回为空');
    }
    const queryVec = Float32Array.from(queryVecRaw);
    清零向量失败计数();

    const 分表 = new Map<string, number>();
    for (let i = 0; i < 早期列表.length; i++) {
      const vec = 已缓存.get(键们[i]);
      if (!vec) continue;
      const sim = 余弦相似度(queryVec, vec);
      分表.set(归一引用(早期列表[i].编码), sim);
    }
    return 分表;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    记向量失败(msg);
    console.warn('[剧情导演·记忆向量] 向量召回失败，本轮已自动退回本地 BM25:', msg);
    return 空;
  }
}
