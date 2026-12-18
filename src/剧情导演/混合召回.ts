// 剧情导演 · 纯本地混合算法召回核心引擎（零 DOM / 宿主依赖）
import type { 导演账本, 导演记忆条 } from './schema';
import { 归一引用 } from './记忆检索';
import { 推导角色定位 } from './账本数据';
import {
  中文停用词,
  中文助词切分正则,
  基础概念槽列表,
} from './基础概念槽';

export type 记忆显著度 = 'milestone' | 'high' | 'normal' | 'low';

export type 扩展导演记忆条 = 导演记忆条 & {
  概念?: string[];
  钩子?: string[];
  显著度?: 记忆显著度;
};

export interface 混合召回查询 {
  查询文本: string;
  活跃角色?: string[];
  角色权重?: Record<string, number>;
  必含编码?: Iterable<string>;
  查询概念?: string[];
}

export interface 可置信实体项 {
  name: string;
  norm: string;
  confidence: number;
  tier: 'verified' | 'trusted' | 'candidate';
  df: number;
  idf: number;
  dfRatio: number;
  roleWeight: number;
}

export interface 可置信概念项 {
  id: string;
  label: string;
  norm: string;
  confidence: number;
  tier: 'verified' | 'trusted' | 'base' | 'candidate';
  isBase: boolean;
  terms: string[];
  df: number;
  idf: number;
  dfRatio: number;
}

export interface 共现边 {
  target: string;
  cooc: number;
  pmi: number;
  weight: number;
}

export interface 导演可置信池 {
  记忆总数: number;
  实体表: Map<string, 可置信实体项>;
  实体名按长度降序: 可置信实体项[];
  概念表: Map<string, 可置信概念项>;
  实体共现图: Map<string, 共现边[]>;
  概念共现图: Map<string, 共现边[]>;
  记忆实体集: Map<string, Set<string>>;
  记忆概念集: Map<string, Set<string>>;
  边总数: number;
}

export interface 混合打分选项 {
  池?: 导演可置信池;
  mmrPenalty?: number;
  mmrJaccardThreshold?: number;
  启用Stage2?: boolean;
  实体权重?: number;
  bm25权重?: number;
  概念权重?: number;
  图谱权重?: number;
  先验权重?: number;
  limit?: number;
}

export interface 混合召回候选明细 {
  编码: string;
  条: 扩展导演记忆条;
  总分: number;
  实体分: number;
  bm25分: number;
  概念分: number;
  图谱分: number;
  先验分: number;
  共现边数: number;
  命中概念: string[];
  命中实体: string[];
}

export interface 混合召回打分结果 {
  分表: Map<string, number>;
  候选们: 混合召回候选明细[];
  池摘要: { 实体数: number; 概念数: number; 边数: number };
}

export interface 预调档选项 {
  上限?: number;
  最低分?: number;
  排除编码?: Iterable<string>;
  跳过最新条数?: number;
}

const 实体分隔正则 = /[、，,；;/|&｜\s]+/;
const 英文编码正则 = /[a-z0-9][a-z0-9_-]{1,}/g;
const 连续汉字正则 = /[\u4e00-\u9fff]+/g;
const 高频虚字集 = new Set('的一是不了人我在有他这为之大来以个中上们到说国和地也子时道出而要于就下得可你年生自会那后能对着事其里所去行过家十用发天如然作方成者多日都三小军二无同么经法当起与好看学进种将还分此心前面又定见只主没公从'.split(''));

/** 全角 ASCII 转半角、全角空格转半角、小写化、折叠空白并 trim */
export function 规范化表面文本(text: unknown): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 0xff01 && code <= 0xff5e) {
      out += String.fromCharCode(code - 0xfee0);
    } else if (code === 0x3000) {
      out += ' ';
    } else {
      out += raw[i];
    }
  }
  return out.toLowerCase().replace(/\s+/g, ' ').trim();
}

function 是有效实体表面(norm: string): boolean {
  if (!norm || norm.length < 2 || norm.length > 20) return false;
  if (中文停用词.has(norm)) return false;
  if (/^\d+$/.test(norm)) return false;
  return true;
}

function 拆分短词(raw: unknown, maxLen = 14): string[] {
  const s = String(raw ?? '').trim();
  if (!s) return [];
  const out: string[] = [];
  for (const part of s.split(实体分隔正则)) {
    const p = part.trim();
    if (p.length >= 2 && p.length <= maxLen) out.push(p);
  }
  return out;
}

function 平滑IDF(df: number, N: number): number {
  const n = Math.max(1, N);
  const d = Math.max(0, Math.min(n, df));
  return Math.log(1 + (n - d + 0.5) / (d + 0.5));
}

function Hub抑制系数(dfRatio: number): number {
  if (dfRatio <= 0.22) return 1.0;
  if (dfRatio <= 0.45) return 1 / (1 + 2.6 * (dfRatio - 0.22));
  const atBoundary = 1 / (1 + 2.6 * 0.23);
  return atBoundary * Math.exp(-4.8 * (dfRatio - 0.45));
}

function Hub图谱扩散系数(dfRatio: number): number {
  if (dfRatio > 0.75) return 0;
  if (dfRatio <= 0.22) return 1.0;
  if (dfRatio <= 0.45) return 1 / (1 + 2.4 * (dfRatio - 0.22));
  const atBoundary = 1 / (1 + 2.4 * 0.23);
  return atBoundary * Math.exp(-6.2 * (dfRatio - 0.45));
}

/** 从导演账本提取 L1 硬源高置信实体（confidence = 1.0, tier = 'verified'） */
export function 提取账本L1硬源(账本?: 导演账本 | null): 可置信实体项[] {
  if (!账本) return [];
  const 表 = new Map<string, 可置信实体项>();
  const 注册 = (rawName: unknown, roleWeight: number) => {
    const name = String(rawName ?? '').trim();
    const norm = 规范化表面文本(name);
    if (!是有效实体表面(norm)) return;
    const 已有 = 表.get(norm);
    if (已有) {
      已有.roleWeight = Math.max(已有.roleWeight, roleWeight);
    } else {
      表.set(norm, {
        name,
        norm,
        confidence: 1.0,
        tier: 'verified',
        df: 0,
        idf: 0,
        dfRatio: 0,
        roleWeight,
      });
    }
  };

  注册(账本.当前视角, 6.0);
  注册(账本.续演视角, 5.5);

  for (const 命 of 账本.角色命运 ?? []) {
    const 定位 = 推导角色定位(命, 账本);
    const 权 = 定位 === '核心' ? 6.0 : 定位 === '配角' ? 3.5 : 1.8;
    注册(命.角色ID, 权);
    for (const 关 of 命.当前关系 ?? []) {
      注册(关?.对方ID, 2.2);
    }
  }

  for (const 伏 of 账本.伏笔 ?? []) {
    if (伏.状态 === '已引爆' || 伏.状态 === '已消亡') continue;
    for (const r of 伏.关联角色 ?? []) 注册(r, 4.5);
    for (const r of 伏.知情角色 ?? []) 注册(r, 3.0);
    for (const kw of 拆分短词(伏.公开线头, 12)) 注册(kw, 2.5);
    for (const kw of 拆分短词(伏.关联冲突, 12)) 注册(kw, 2.5);
  }

  for (const 冲 of 账本.冲突 ?? []) {
    if (冲.阶段 === '已收档') continue;
    for (const kw of 拆分短词(冲.名, 14)) 注册(kw, 3.0);
    for (const kw of 拆分短词(冲.对立面, 12)) 注册(kw, 3.5);
  }

  for (const 债 of 账本.因果债 ?? []) {
    if (债.状态 !== '潜伏' && 债.状态 !== '反噬中') continue;
    for (const kw of 拆分短词(债.名, 14)) 注册(kw, 3.0);
    for (const kw of 拆分短词(债.受害或见证, 12)) 注册(kw, 3.5);
  }

  for (const 势 of 账本.势位与威望 ?? []) {
    if (势.状态 === '失效') continue;
    for (const kw of 拆分短词(势.名, 14)) 注册(kw, 2.8);
    for (const kw of 拆分短词(势.威慑对象, 12)) 注册(kw, 2.5);
  }

  return [...表.values()];
}

function 扫描实体跨度(
  normText: string,
  实体列表: readonly 可置信实体项[],
): { 命中规范名: string[]; 掩蔽文本: string } {
  if (!normText || !实体列表.length) return { 命中规范名: [], 掩蔽文本: normText };
  const chars = normText.split('');
  const masked = new Uint8Array(chars.length);
  const 命中集 = new Set<string>();

  for (const ent of 实体列表) {
    const surface = ent.norm;
    const len = surface.length;
    if (len < 2) continue;
    let pos = normText.indexOf(surface, 0);
    while (pos >= 0) {
      let overlap = false;
      for (let i = pos; i < pos + len; i++) {
        if (masked[i]) {
          overlap = true;
          break;
        }
      }
      if (!overlap) {
        命中集.add(surface);
        for (let i = pos; i < pos + len; i++) masked[i] = 1;
      }
      pos = normText.indexOf(surface, pos + (overlap ? 1 : len));
    }
  }

  if (!命中集.size) return { 命中规范名: [], 掩蔽文本: normText };
  for (let i = 0; i < chars.length; i++) {
    if (masked[i]) chars[i] = ' ';
  }
  return { 命中规范名: [...命中集], 掩蔽文本: chars.join('') };
}

function 构建正向PMI共现图(
  记忆节点集: Map<string, Set<string>>,
  节点Df表: Map<string, number>,
  N: number,
  maxDfRatio: number,
  topK: number,
): { 图: Map<string, 共现边[]>; 无向边数: number } {
  const 图 = new Map<string, 共现边[]>();
  if (N < 2) return { 图, 无向边数: 0 };

  const pairCount = new Map<string, number>();
  for (const 节点集 of 记忆节点集.values()) {
    const 合格 = [...节点集].filter(id => {
      const df = 节点Df表.get(id) ?? 0;
      return df > 0 && df / N <= maxDfRatio;
    });
    合格.sort();
    for (let i = 0; i < 合格.length; i++) {
      for (let j = i + 1; j < 合格.length; j++) {
        const key = `${合格[i]}\0${合格[j]}`;
        pairCount.set(key, (pairCount.get(key) ?? 0) + 1);
      }
    }
  }

  const 临时邻接 = new Map<string, 共现边[]>();
  const 推边 = (u: string, v: string, cooc: number, pmi: number, weight: number) => {
    let list = 临时邻接.get(u);
    if (!list) {
      list = [];
      临时邻接.set(u, list);
    }
    list.push({ target: v, cooc, pmi, weight });
  };

  for (const [key, cooc] of pairCount.entries()) {
    if (cooc < 2) continue;
    const sep = key.indexOf('\0');
    const u = key.slice(0, sep);
    const v = key.slice(sep + 1);
    const dfU = 节点Df表.get(u) ?? 0;
    const dfV = 节点Df表.get(v) ?? 0;
    if (!dfU || !dfV) continue;
    const pmi = Math.log((cooc * N) / (dfU * dfV));
    if (pmi <= 0) continue;
    const weight = pmi * Math.min(1.8, Math.log2(1 + cooc));
    推边(u, v, cooc, pmi, weight);
    推边(v, u, cooc, pmi, weight);
  }

  const 唯一无向边 = new Set<string>();
  for (const [u, edges] of 临时邻接.entries()) {
    edges.sort((a, b) => b.weight - a.weight || b.cooc - a.cooc || a.target.localeCompare(b.target));
    const trimmed = edges.slice(0, topK);
    图.set(u, trimmed);
    for (const e of trimmed) {
      const pairKey = u < e.target ? `${u}\0${e.target}` : `${e.target}\0${u}`;
      唯一无向边.add(pairKey);
    }
  }

  return { 图, 无向边数: 唯一无向边.size };
}

/** 构建 L1 硬源 + 10 组基础概念槽 + L2 软源折叠 + L3 统计/PMI共现图的可置信池 */
export function 构建导演可置信池(
  记忆们: readonly 扩展导演记忆条[],
  账本?: 导演账本 | null,
): 导演可置信池 {
  const 实体表 = new Map<string, 可置信实体项>();
  const 概念表 = new Map<string, 可置信概念项>();
  const 基础槽按标签 = new Map<string, string>();

  // 1. L1 硬源
  for (const ent of 提取账本L1硬源(账本)) {
    实体表.set(ent.norm, ent);
  }

  // 2. 10 组基础概念槽
  for (const slot of 基础概念槽列表) {
    const normId = 规范化表面文本(slot.id);
    const normLabel = 规范化表面文本(slot.label);
    const terms = [...new Set(slot.terms.map(t => 规范化表面文本(t)).filter(t => t.length >= 2))];
    概念表.set(normId, {
      id: slot.id,
      label: slot.label,
      norm: normId,
      confidence: slot.initialConfidence,
      tier: 'base',
      isBase: true,
      terms,
      df: 0,
      idf: 0,
      dfRatio: 0,
    });
    基础槽按标签.set(normId, normId);
    基础槽按标签.set(normLabel, normId);
  }

  // 3. L2 软源第一遍：收集显式涉及角色、动态概念与钩子
  const 注册软实体 = (raw: unknown) => {
    const name = String(raw ?? '').trim();
    const norm = 规范化表面文本(name);
    if (!是有效实体表面(norm)) return;
    if (!实体表.has(norm)) {
      实体表.set(norm, {
        name,
        norm,
        confidence: 0.7,
        tier: 'candidate',
        df: 0,
        idf: 0,
        dfRatio: 0,
        roleWeight: 2.0,
      });
    }
  };

  const 归一概念ID = (raw: unknown): string | null => {
    const label = String(raw ?? '').trim();
    const norm = 规范化表面文本(label);
    if (!norm || norm.length < 2 || 中文停用词.has(norm)) return null;
    const hitBase = 基础槽按标签.get(norm);
    if (hitBase) return hitBase;
    const dynKey = norm.startsWith('concept:') ? norm : `concept:${norm}`;
    if (!概念表.has(dynKey)) {
      const cleanLabel = label.replace(/^concept:/i, '').trim() || label;
      const cleanTerm = 规范化表面文本(cleanLabel);
      概念表.set(dynKey, {
        id: dynKey,
        label: cleanLabel,
        norm: dynKey,
        confidence: 0.72,
        tier: 'candidate',
        isBase: false,
        terms: cleanTerm.length >= 2 ? [cleanTerm] : [],
        df: 0,
        idf: 0,
        dfRatio: 0,
      });
    }
    return dynKey;
  };

  for (const 条 of 记忆们) {
    for (const r of 条.涉及角色 ?? []) 注册软实体(r);
    for (const c of 条.概念 ?? []) 归一概念ID(c);
    for (const h of 条.钩子 ?? []) {
      const s = String(h ?? '').trim();
      if (s.length >= 2 && s.length <= 12) 归一概念ID(s);
    }
  }

  const 实体名按长度降序 = [...实体表.values()].sort(
    (a, b) => b.norm.length - a.norm.length || b.confidence - a.confidence || a.norm.localeCompare(b.norm),
  );

  // 4. L2 软源第二遍：逐条记忆绑定实体与概念（无标签旧记忆自动全文本扫描退化）
  const 记忆实体集 = new Map<string, Set<string>>();
  const 记忆概念集 = new Map<string, Set<string>>();
  const 实体Df表 = new Map<string, number>();
  const 概念Df表 = new Map<string, number>();

  for (const 条 of 记忆们) {
    const code = 归一引用(条.编码);
    if (!code) continue;
    const entSet = new Set<string>();
    const conSet = new Set<string>();

    const fullNorm = 规范化表面文本(
      [条.概览, 条.事实卡, ...(条.涉及角色 ?? []), ...(条.钩子 ?? []), ...(条.概念 ?? [])]
        .filter(Boolean)
        .join(' '),
    );

    for (const r of 条.涉及角色 ?? []) {
      const norm = 规范化表面文本(r);
      if (实体表.has(norm)) entSet.add(norm);
    }
    const { 命中规范名 } = 扫描实体跨度(fullNorm, 实体名按长度降序);
    for (const norm of 命中规范名) entSet.add(norm);

    for (const c of 条.概念 ?? []) {
      const cid = 归一概念ID(c);
      if (cid) conSet.add(cid);
    }
    for (const h of 条.钩子 ?? []) {
      const s = String(h ?? '').trim();
      const cid = s.length >= 2 && s.length <= 12 ? 归一概念ID(s) : null;
      if (cid) conSet.add(cid);
    }
    for (const [cid, item] of 概念表.entries()) {
      if (conSet.has(cid)) continue;
      for (const term of item.terms) {
        if (fullNorm.includes(term)) {
          conSet.add(cid);
          break;
        }
      }
    }

    记忆实体集.set(code, entSet);
    记忆概念集.set(code, conSet);
    for (const e of entSet) 实体Df表.set(e, (实体Df表.get(e) ?? 0) + 1);
    for (const c of conSet) 概念Df表.set(c, (概念Df表.get(c) ?? 0) + 1);
  }

  // 5. L3 统计源：df / idf / 晋升 trusted + 1-hop 正向 PMI 共现图
  const N = Math.max(1, 记忆们.length);
  for (const [norm, ent] of 实体表.entries()) {
    const df = 实体Df表.get(norm) ?? 0;
    ent.df = df;
    ent.dfRatio = df / N;
    ent.idf = 平滑IDF(df, N);
    if (ent.tier !== 'verified' && df >= 2) {
      ent.tier = 'trusted';
      ent.confidence = Math.min(0.95, 0.85 + 0.02 * Math.min(5, df - 2));
    }
  }

  for (const [cid, con] of 概念表.entries()) {
    const df = 概念Df表.get(cid) ?? 0;
    con.df = df;
    con.dfRatio = df / N;
    con.idf = 平滑IDF(df, N);
    if (df >= 2) {
      if (con.isBase) {
        con.tier = 'trusted';
        con.confidence = Math.min(0.92, Math.max(con.confidence, 0.72 + 0.03 * Math.min(6, df - 1)));
      } else if (con.tier !== 'verified') {
        con.tier = 'trusted';
        con.confidence = Math.min(0.95, 0.85 + 0.02 * Math.min(5, df - 2));
      }
    }
  }

  const 实体图结果 = 构建正向PMI共现图(记忆实体集, 实体Df表, N, 0.75, 8);
  const 概念图结果 = 构建正向PMI共现图(记忆概念集, 概念Df表, N, 0.65, 12);

  return {
    记忆总数: 记忆们.length,
    实体表,
    实体名按长度降序,
    概念表,
    实体共现图: 实体图结果.图,
    概念共现图: 概念图结果.图,
    记忆实体集,
    记忆概念集,
    边总数: 实体图结果.无向边数 + 概念图结果.无向边数,
  };
}

/** 去噪混合分词：可选实体跨度掩蔽 + 中文助词切分 + 2/3-gram + 停用词过滤 + 英文数字编码 */
export function 去噪混合分词(
  text: unknown,
  pool?: 导演可置信池 | null,
  opts?: { excludeEntitySpans?: boolean },
): string[] {
  let norm = 规范化表面文本(text);
  if (!norm) return [];

  if (pool && pool.实体名按长度降序.length > 0 && opts?.excludeEntitySpans) {
    norm = 扫描实体跨度(norm, pool.实体名按长度降序).掩蔽文本;
  }

  const tokens: string[] = [];

  for (const m of norm.matchAll(英文编码正则)) {
    const tok = m[0];
    if (tok.length >= 2) tokens.push(tok);
  }

  for (const m of norm.matchAll(连续汉字正则)) {
    const run = m[0];
    const parts = run.split(中文助词切分正则);
    for (const seg of parts) {
      if (seg.length < 2) continue;
      for (let i = 0; i < seg.length - 1; i++) {
        const bg = seg.slice(i, i + 2);
        if (!中文停用词.has(bg)) tokens.push(bg);
      }
      if (seg.length >= 3 && seg.length <= 20) {
        for (let i = 0; i < seg.length - 2; i++) {
          const tg = seg.slice(i, i + 3);
          if (!中文停用词.has(tg)) tokens.push(tg);
        }
      }
    }
  }

  return tokens;
}

function 提取稀有单字语素(text: string, pool?: 导演可置信池 | null): Set<string> {
  let norm = 规范化表面文本(text);
  if (!norm) return new Set();
  if (pool && pool.实体名按长度降序.length > 0) {
    norm = 扫描实体跨度(norm, pool.实体名按长度降序).掩蔽文本;
  }
  const out = new Set<string>();
  for (const m of norm.matchAll(连续汉字正则)) {
    for (const seg of m[0].split(中文助词切分正则)) {
      for (let i = 0; i < seg.length; i++) {
        const ch = seg[i];
        if (!高频虚字集.has(ch)) out.add(ch);
      }
    }
  }
  return out;
}

function 提取2Gram集合(text: string): Set<string> {
  const norm = 规范化表面文本(text);
  const out = new Set<string>();
  if (!norm) return out;
  for (const m of norm.matchAll(连续汉字正则)) {
    const run = m[0];
    for (let i = 0; i < run.length - 1; i++) {
      const bg = run.slice(i, i + 2);
      if (!中文停用词.has(bg)) out.add(bg);
    }
  }
  for (const m of norm.matchAll(英文编码正则)) {
    out.add(m[0]);
  }
  return out;
}

function 计算Jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) {
    if (large.has(x)) inter++;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

function 计算先验分(条: 扩展导演记忆条, maxFloor: number): number {
  const floorDiff = Math.max(0, maxFloor - (Number(条.结束楼层) || 0));
  const recency = 0.25 + 0.50 * Math.exp(-0.015 * floorDiff);
  const salienceBonus =
    条.显著度 === 'milestone'
      ? 0.35
      : 条.显著度 === 'high'
        ? 0.2
        : 条.显著度 === 'normal'
          ? 0.05
          : 条.显著度 === 'low'
            ? -0.08
            : 0;
  const hookBonus = (条.钩子?.length ?? 0) > 0 ? 0.12 : 0;
  return Math.max(0, Math.min(1, recency + salienceBonus + hookBonus));
}

/** 混合算法核心打分：4路正交信号 + 先验 + Stage 2 叙事弧线 PRF/PPR + MMR 多样性软惩罚 */
export function 混合算法打分(
  候选们: readonly 扩展导演记忆条[],
  查询: 混合召回查询,
  账本?: 导演账本 | null,
  选项: 混合打分选项 = {},
): 混合召回打分结果 {
  const 空分表 = new Map<string, number>();
  if (!候选们.length) {
    return { 分表: 空分表, 候选们: [], 池摘要: { 实体数: 0, 概念数: 0, 边数: 0 } };
  }

  const pool = 选项.池 ?? 构建导演可置信池(候选们, 账本);
  const N = 候选们.length;
  const normQuery = 规范化表面文本(查询.查询文本);

  // 1. 解析查询实体（来自查询文本、活跃角色、角色权重）
  const queryEntityWeights = new Map<string, number>();
  const 加查询实体 = (rawName: unknown, boost: number) => {
    const norm = 规范化表面文本(rawName);
    if (!norm || !pool.实体表.has(norm)) return;
    queryEntityWeights.set(norm, Math.max(queryEntityWeights.get(norm) ?? 0, boost));
  };

  for (const [name, w] of Object.entries(查询.角色权重 ?? {})) {
    const num = Number(w);
    if (Number.isFinite(num) && num > 0) {
      加查询实体(name, 1.0 + Math.min(0.65, Math.max(0, (num - 2) / 8)));
    }
  }
  for (const r of 查询.活跃角色 ?? []) 加查询实体(r, 1.15);
  const 查询扫描 = 扫描实体跨度(normQuery, pool.实体名按长度降序);
  for (const norm of 查询扫描.命中规范名) {
    加查询实体(norm, (queryEntityWeights.get(norm) ?? 1.0) * 1.25);
  }

  let queryEntityMass = 0;
  for (const [norm, qw] of queryEntityWeights.entries()) {
    const ent = pool.实体表.get(norm)!;
    queryEntityMass += ent.idf * ent.confidence * qw * Hub抑制系数(ent.dfRatio);
  }

  // 2. 解析查询概念
  const queryConceptWeights = new Map<string, number>();
  const 标签转概念ID = new Map<string, string>();
  for (const [cid, item] of pool.概念表.entries()) {
    标签转概念ID.set(cid, cid);
    标签转概念ID.set(规范化表面文本(item.label), cid);
  }
  for (const rawC of 查询.查询概念 ?? []) {
    const normC = 规范化表面文本(rawC);
    const cid = 标签转概念ID.get(normC) ?? 标签转概念ID.get(`concept:${normC}`);
    if (cid) queryConceptWeights.set(cid, Math.max(queryConceptWeights.get(cid) ?? 0, 1.25));
  }
  for (const [cid, item] of pool.概念表.entries()) {
    let hits = 0;
    for (const term of item.terms) {
      if (normQuery.includes(term)) hits++;
    }
    if (hits > 0) {
      const strength = 1.0 + 0.35 * Math.min(hits - 1, 4);
      queryConceptWeights.set(cid, Math.max(queryConceptWeights.get(cid) ?? 0, strength));
    }
  }

  // 3. 查询分词（掩蔽实体跨度，与实体分正交）与多字段 BM25F 预处理
  const queryTokens = 去噪混合分词(normQuery, pool, { excludeEntitySpans: true });
  const queryTokenTf = new Map<string, number>();
  for (const t of queryTokens) queryTokenTf.set(t, (queryTokenTf.get(t) ?? 0) + 1);
  const uniqueQueryTokens = [...queryTokenTf.keys()];

  const queryMorphemes = 提取稀有单字语素(normQuery, pool);

  const docFields = 候选们.map(条 => {
    const fRoleHook = 去噪混合分词(
      [...(条.涉及角色 ?? []), ...(条.钩子 ?? [])].join(' '),
      pool,
      { excludeEntitySpans: true },
    );
    const fOverview = 去噪混合分词(条.概览, pool, { excludeEntitySpans: true });
    const fFact = 去噪混合分词(条.事实卡, pool, { excludeEntitySpans: true });
    const morphemes = 提取稀有单字语素(`${条.概览} ${条.事实卡}`, pool);
    return { fRoleHook, fOverview, fFact, morphemes };
  });

  const tokenDf = new Map<string, number>();
  const morphemeDf = new Map<string, number>();
  let sumLenRH = 0;
  let sumLenOv = 0;
  let sumLenFt = 0;

  const docTfMaps = docFields.map(df => {
    sumLenRH += df.fRoleHook.length;
    sumLenOv += df.fOverview.length;
    sumLenFt += df.fFact.length;
    const seen = new Set<string>();
    const mapRH = new Map<string, number>();
    const mapOv = new Map<string, number>();
    const mapFt = new Map<string, number>();
    for (const t of df.fRoleHook) { mapRH.set(t, (mapRH.get(t) ?? 0) + 1); seen.add(t); }
    for (const t of df.fOverview) { mapOv.set(t, (mapOv.get(t) ?? 0) + 1); seen.add(t); }
    for (const t of df.fFact) { mapFt.set(t, (mapFt.get(t) ?? 0) + 1); seen.add(t); }
    for (const t of seen) tokenDf.set(t, (tokenDf.get(t) ?? 0) + 1);
    for (const ch of df.morphemes) morphemeDf.set(ch, (morphemeDf.get(ch) ?? 0) + 1);
    return { mapRH, mapOv, mapFt, allTokens: seen };
  });

  const avgLenRH = sumLenRH / N || 1;
  const avgLenOv = sumLenOv / N || 1;
  const avgLenFt = sumLenFt / N || 1;

  // 长查询自适应 BM25 饱和参数与背景噪声期望
  let activeIdfMass = 0;
  let expectedBgBm25 = 0;
  const tokenIdfCache = new Map<string, number>();
  for (const t of uniqueQueryTokens) {
    const df = tokenDf.get(t) ?? 0;
    const idf = 平滑IDF(df, N);
    tokenIdfCache.set(t, idf);
    if (df > 0) {
      activeIdfMass += idf;
      expectedBgBm25 += (df / N) * idf;
    }
  }
  const bm25SaturationTau = Math.max(2.2, 0.30 * activeIdfMass + 0.75 * expectedBgBm25);

  // 4. 预计算 1-hop PMI 共现扩散目标权重
  const graphEntityTargets = new Map<string, { weight: number; edgeCount: number }>();
  for (const [qEntNorm, qw] of queryEntityWeights.entries()) {
    const qEnt = pool.实体表.get(qEntNorm);
    if (!qEnt) continue;
    const srcHub = Hub图谱扩散系数(qEnt.dfRatio);
    if (srcHub <= 0) continue;
    const edges = pool.实体共现图.get(qEntNorm) ?? [];
    for (const edge of edges) {
      if (queryEntityWeights.has(edge.target)) continue;
      const dstEnt = pool.实体表.get(edge.target);
      if (!dstEnt) continue;
      const dstHub = Hub图谱扩散系数(dstEnt.dfRatio);
      if (dstHub <= 0) continue;
      const contrib = edge.weight * qw * srcHub * dstHub * dstEnt.idf;
      const cur = graphEntityTargets.get(edge.target) ?? { weight: 0, edgeCount: 0 };
      cur.weight += contrib;
      cur.edgeCount += 1;
      graphEntityTargets.set(edge.target, cur);
    }
  }

  const graphConceptTargets = new Map<string, { weight: number; edgeCount: number }>();
  for (const [qCid, qw] of queryConceptWeights.entries()) {
    const qCon = pool.概念表.get(qCid);
    if (!qCon || qCon.dfRatio > 0.65) continue;
    const edges = pool.概念共现图.get(qCid) ?? [];
    for (const edge of edges) {
      if (queryConceptWeights.has(edge.target)) continue;
      const dstCon = pool.概念表.get(edge.target);
      if (!dstCon || dstCon.dfRatio > 0.65) continue;
      const contrib = 0.65 * edge.weight * qw * dstCon.idf;
      const cur = graphConceptTargets.get(edge.target) ?? { weight: 0, edgeCount: 0 };
      cur.weight += contrib;
      cur.edgeCount += 1;
      graphConceptTargets.set(edge.target, cur);
    }
  }

  const hasGraphPotential = graphEntityTargets.size > 0 || graphConceptTargets.size > 0;
  const graphSaturationTau = Math.max(
    1.1,
    0.55 * Math.sqrt(Math.max(1, queryEntityWeights.size + queryConceptWeights.size)),
  );

  // 查询概念向量模长（温和贝叶斯 L2 平滑）
  let queryConNormSq = 0;
  const queryConVec = new Map<string, number>();
  for (const [cid, strength] of queryConceptWeights.entries()) {
    const con = pool.概念表.get(cid);
    if (!con) continue;
    const w = con.idf * con.confidence * (con.isBase ? 0.92 : 1.1) * strength;
    queryConVec.set(cid, w);
    queryConNormSq += w * w;
  }

  const maxFloor = 候选们.reduce((m, x) => Math.max(m, Number(x.结束楼层) || 0), 0);
  const wEnt = 选项.实体权重 ?? 0.34;
  const wBm25 = 选项.bm25权重 ?? 0.30;
  const wCon = 选项.概念权重 ?? 0.20;
  const wGraph = 选项.图谱权重 ?? 0.16;
  const wPrior = 选项.先验权重 ?? 0.08;

  const activeWeightSum =
    (queryEntityWeights.size > 0 ? wEnt : 0) +
    (uniqueQueryTokens.length > 0 ? wBm25 : 0) +
    (queryConVec.size > 0 ? wCon : 0) +
    (hasGraphPotential ? wGraph : 0);

  const entityTau = Math.max(1.1, 0.42 * queryEntityMass);

  // 5. Stage 1：逐候选计算 4 路正交信号 + 先验 + 自适应融合
  interface 中间候选 {
    index: number;
    编码: string;
    条: 扩展导演记忆条;
    实体分: number;
    bm25分: number;
    概念分: number;
    图谱分: number;
    先验分: number;
    共现边数: number;
    命中概念: string[];
    命中实体: string[];
    stage1分: number;
    融合分: number;
  }

  const 中间们: 中间候选[] = 候选们.map((条, idx) => {
    const 编码 = 归一引用(条.编码);
    const docEnts = pool.记忆实体集.get(编码) ?? new Set<string>();
    const docCons = pool.记忆概念集.get(编码) ?? new Set<string>();
    const explicitRoles = new Set((条.涉及角色 ?? []).map(r => 规范化表面文本(r)));

    // 5.1 实体分
    let rawEnt = 0;
    let nonHubMatched = 0;
    const matchedEntList: { name: string; score: number }[] = [];
    for (const [norm, qw] of queryEntityWeights.entries()) {
      if (!docEnts.has(norm)) continue;
      const ent = pool.实体表.get(norm)!;
      const hub = Hub抑制系数(ent.dfRatio);
      const roleBoost = explicitRoles.has(norm) ? 1.15 : 1.0;
      const contrib = ent.idf * ent.confidence * qw * hub * roleBoost;
      rawEnt += contrib;
      if (ent.dfRatio <= 0.45) nonHubMatched++;
      matchedEntList.push({ name: ent.name, score: contrib });
    }
    matchedEntList.sort((a, b) => b.score - a.score);
    const 实体分 = rawEnt > 0 ? rawEnt / (rawEnt + entityTau) : 0;

    // 5.2 多字段 BM25F（涉及角色/钩子 2.8 > 概览 2.2 > 事实卡 1.0）
    const tfInfo = docTfMaps[idx];
    const fInfo = docFields[idx];
    let rawBm25 = 0;
    const k1 = 1.5;
    const b = 0.65;
    for (const t of uniqueQueryTokens) {
      const tfRH = tfInfo.mapRH.get(t) ?? 0;
      const tfOv = tfInfo.mapOv.get(t) ?? 0;
      const tfFt = tfInfo.mapFt.get(t) ?? 0;
      if (!tfRH && !tfOv && !tfFt) continue;
      const df = tokenDf.get(t) ?? 1;
      const dfRatio = df / N;
      const idf = tokenIdfCache.get(t) ?? 平滑IDF(df, N);
      // 高频 2-gram 降权 + 3-gram 短语增强
      const highFreqDamp = t.length === 2 && dfRatio > 0.4 ? Math.max(0.25, 1 - (dfRatio - 0.4)) : 1.0;
      const phraseBoost = t.length >= 3 && dfRatio <= 0.35 ? 1.35 : 1.0;
      const qFreqBoost = 1 + 0.15 * Math.min(3, (queryTokenTf.get(t) ?? 1) - 1);

      const normRH = tfRH > 0 ? (2.8 * tfRH) / (1 - b + b * (fInfo.fRoleHook.length / avgLenRH)) : 0;
      const normOv = tfOv > 0 ? (2.2 * tfOv) / (1 - b + b * (fInfo.fOverview.length / avgLenOv)) : 0;
      const normFt = tfFt > 0 ? (1.0 * tfFt) / (1 - b + b * (fInfo.fFact.length / avgLenFt)) : 0;
      const weightedTf = normRH + normOv + normFt;

      rawBm25 += idf * highFreqDamp * phraseBoost * qFreqBoost * ((weightedTf * (k1 + 1)) / (weightedTf + k1));
    }

    // 稀有高 IDF 汉字语素兜底
    if (queryMorphemes.size > 0 && fInfo.morphemes.size > 0) {
      let rareOverlap = 0;
      for (const ch of queryMorphemes) {
        if (!fInfo.morphemes.has(ch)) continue;
        const mdf = morphemeDf.get(ch) ?? N;
        if (mdf / N <= 0.25) {
          rareOverlap += 平滑IDF(mdf, N);
        }
      }
      if (rareOverlap > 0) {
        rawBm25 += Math.min(1.2, 0.22 * rareOverlap);
      }
    }

    const netBm25 = Math.max(0, rawBm25 - 0.3 * expectedBgBm25);
    const bm25分 = netBm25 > 0 ? netBm25 / (netBm25 + bm25SaturationTau) : 0;

    // 5.3 概念分（温和贝叶斯 L2 平滑余弦）
    let conDot = 0;
    let docConNormSq = 0;
    const matchedConList: { label: string; score: number }[] = [];
    for (const cid of docCons) {
      const con = pool.概念表.get(cid);
      if (!con) continue;
      const dw = con.idf * con.confidence * (con.isBase ? 0.92 : 1.1);
      docConNormSq += dw * dw;
      const qw = queryConVec.get(cid);
      if (qw) {
        const prod = qw * dw;
        conDot += prod;
        matchedConList.push({ label: con.label, score: prod });
      }
    }
    matchedConList.sort((a, b) => b.score - a.score);
    const 概念分 =
      conDot > 0
        ? conDot / (Math.sqrt(queryConNormSq + 0.9) * Math.sqrt(docConNormSq + 0.9))
        : 0;

    // 5.4 图谱分（1-hop 正向 PMI 共现扩散）
    let rawGraph = 0;
    let 共现边数 = 0;
    for (const entNorm of docEnts) {
      const hit = graphEntityTargets.get(entNorm);
      if (hit) {
        rawGraph += hit.weight;
        共现边数 += hit.edgeCount;
      }
    }
    for (const cid of docCons) {
      const hit = graphConceptTargets.get(cid);
      if (hit) {
        rawGraph += hit.weight;
        共现边数 += hit.edgeCount;
      }
    }
    const 图谱分 = rawGraph > 0 ? rawGraph / (rawGraph + graphSaturationTau) : 0;

    // 5.5 先验分
    const 先验分 = 计算先验分(条, maxFloor);

    // 5.6 Stage 1 融合：自适应分母 + 多路共振乘子 + 多实体联合交集奖励
    let signalScore =
      activeWeightSum > 0
        ? (wEnt * 实体分 + wBm25 * bm25分 + wCon * 概念分 + wGraph * 图谱分) / activeWeightSum
        : 0;

    let activeChannelCount = 0;
    if (实体分 >= 0.14) activeChannelCount++;
    if (bm25分 >= 0.14) activeChannelCount++;
    if (概念分 >= 0.14) activeChannelCount++;
    if (图谱分 >= 0.14) activeChannelCount++;
    if (activeChannelCount >= 2) {
      signalScore *= 1 + 0.08 * (activeChannelCount - 1);
    }

    if (nonHubMatched >= 2) {
      signalScore += Math.min(0.14, 0.06 * (nonHubMatched - 1));
    }

    const priorFactor = signalScore > 0.05 ? 1.0 : 0.22;
    const stage1分 = Math.min(1, signalScore + wPrior * 先验分 * priorFactor);

    return {
      index: idx,
      编码,
      条,
      实体分,
      bm25分,
      概念分,
      图谱分,
      先验分,
      共现边数,
      命中概念: matchedConList.map(x => x.label),
      命中实体: matchedEntList.map(x => x.name),
      stage1分,
      融合分: stage1分,
    };
  });

  // 6. Stage 2：叙事弧线 PRF + 轻量 2 步异构图 PPR（默认开启，候选数 >= 3 时生效）
  const 启用Stage2 = 选项.启用Stage2 !== false && N >= 3;
  if (启用Stage2) {
    const 按S1排 = [...中间们].sort((a, b) => b.stage1分 - a.stage1分);
    const seedLimit = Math.min(3, Math.max(1, Math.floor(N * 0.25)));
    const seeds = 按S1排.slice(0, seedLimit).filter(s => s.stage1分 >= 0.20);

    if (seeds.length > 0) {
      const seedCodeSet = new Set(seeds.map(s => s.编码));
      const seedScoreSum = seeds.reduce((acc, s) => acc + s.stage1分, 0) || 1;

      // 6.1 叙事弧线 PRF 扩展词/实体/概念（仅保留非 Hub 高区分度特征）
      const prfEntities = new Map<string, number>();
      const prfConcepts = new Map<string, number>();
      const prfTokens = new Map<string, number>();

      for (const seed of seeds) {
        const sw = seed.stage1分 / seedScoreSum;
        for (const e of pool.记忆实体集.get(seed.编码) ?? []) {
          const ent = pool.实体表.get(e);
          if (!ent || ent.dfRatio > 0.5) continue;
          const w = sw * ent.idf * Hub抑制系数(ent.dfRatio);
          prfEntities.set(e, (prfEntities.get(e) ?? 0) + w);
        }
        for (const c of pool.记忆概念集.get(seed.编码) ?? []) {
          const con = pool.概念表.get(c);
          if (!con || con.dfRatio > 0.55) continue;
          const w = sw * con.idf * (con.isBase ? 0.6 : 1.0);
          prfConcepts.set(c, (prfConcepts.get(c) ?? 0) + w);
        }
        for (const t of docTfMaps[seed.index].allTokens) {
          const df = tokenDf.get(t) ?? N;
          if (df / N > 0.45) continue;
          const idf = 平滑IDF(df, N);
          prfTokens.set(t, (prfTokens.get(t) ?? 0) + sw * idf);
        }
      }

      // 6.2 轻量 2 步异构图 PPR（Seed Memory -> Entity/Concept -> Memory）
      const nodeMass = new Map<string, number>();
      for (const seed of seeds) {
        const sw = seed.stage1分 / seedScoreSum;
        const ents = [...(pool.记忆实体集.get(seed.编码) ?? [])].filter(
          e => (pool.实体表.get(e)?.dfRatio ?? 1) <= 0.55,
        );
        const cons = [...(pool.记忆概念集.get(seed.编码) ?? [])].filter(
          c => (pool.概念表.get(c)?.dfRatio ?? 1) <= 0.55,
        );
        const deg = ents.length + cons.length * 0.6;
        if (deg <= 0) continue;
        for (const e of ents) {
          const k = `E:${e}`;
          nodeMass.set(k, (nodeMass.get(k) ?? 0) + (sw * 1.0) / deg);
        }
        for (const c of cons) {
          const k = `C:${c}`;
          nodeMass.set(k, (nodeMass.get(k) ?? 0) + (sw * 0.6) / deg);
        }
      }

      const stage2Raw = new Array<number>(N).fill(0);
      let maxStage2 = 0;

      for (let i = 0; i < N; i++) {
        const item = 中间们[i];
        let prfScore = 0;
        let pprScore = 0;

        for (const e of pool.记忆实体集.get(item.编码) ?? []) {
          const pw = prfEntities.get(e);
          if (pw) prfScore += pw * 1.4;
          const nm = nodeMass.get(`E:${e}`);
          if (nm) {
            const df = Math.max(1, pool.实体表.get(e)?.df ?? 1);
            pprScore += nm / Math.sqrt(df);
          }
        }
        for (const c of pool.记忆概念集.get(item.编码) ?? []) {
          const pw = prfConcepts.get(c);
          if (pw) prfScore += pw * 0.7;
          const nm = nodeMass.get(`C:${c}`);
          if (nm) {
            const df = Math.max(1, pool.概念表.get(c)?.df ?? 1);
            pprScore += (0.65 * nm) / Math.sqrt(df);
          }
        }
        for (const t of docTfMaps[item.index].allTokens) {
          const pw = prfTokens.get(t);
          if (pw) prfScore += pw * 0.35;
        }

        const prfNorm = prfScore > 0 ? prfScore / (prfScore + 2.0) : 0;
        const pprNorm = pprScore > 0 ? pprScore / (pprScore + 0.35) : 0;
        // 轻微抑制种子自身循环放大，让同事件线前因后果非种子记忆获得相对提拔
        const selfDamp = seedCodeSet.has(item.编码) ? 0.72 : 1.0;
        const combined = (0.58 * prfNorm + 0.42 * pprNorm) * selfDamp;
        stage2Raw[i] = combined;
        if (combined > maxStage2) maxStage2 = combined;
      }

      if (maxStage2 > 0) {
        const s1Rank = new Map<string, number>();
        按S1排.forEach((x, r) => s1Rank.set(x.编码, r + 1));
        const 按S2排 = [...中间们].sort((a, b) => stage2Raw[b.index] - stage2Raw[a.index]);
        const s2Rank = new Map<string, number>();
        按S2排.forEach((x, r) => s2Rank.set(x.编码, r + 1));

        const topSeedConfidence = seeds[0].stage1分;
        const alpha = Math.min(0.28, 0.16 + 0.18 * topSeedConfidence);
        const rrfK = 20;

        for (let i = 0; i < N; i++) {
          const item = 中间们[i];
          const s2Norm = stage2Raw[i] / maxStage2;
          const r1 = s1Rank.get(item.编码) ?? N;
          const r2 = s2Rank.get(item.编码) ?? N;
          const rrf = (1 / (rrfK + r1) + 0.65 / (rrfK + r2)) * (rrfK + 1) / 1.65;
          item.融合分 = Math.min(1, (1 - alpha) * item.stage1分 + alpha * s2Norm + 0.05 * rrf * (item.stage1分 > 0.04 || s2Norm > 0.25 ? 1 : 0));
        }
      }
    }
  }

  // 7. MMR 2-gram Jaccard 多样性软惩罚重排
  const mmrPenalty = Math.max(0, Math.min(0.95, 选项.mmrPenalty ?? 0.35));
  const mmrThreshold = Math.max(0.05, Math.min(0.99, 选项.mmrJaccardThreshold ?? 0.42));
  const bigramSets = 中间们.map(x => 提取2Gram集合(`${x.条.概览} ${x.条.事实卡}`));

  const remaining = new Set<number>(中间们.map((_, i) => i));
  const maxSimArr = new Float64Array(中间们.length);
  const limit = 选项.limit && 选项.limit > 0 ? Math.min(中间们.length, Math.floor(选项.limit)) : 中间们.length;
  const 候选明细们: 混合召回候选明细[] = [];

  while (remaining.size > 0 && 候选明细们.length < limit) {
    let bestIdx = -1;
    let bestScore = -1;

    for (const idx of remaining) {
      const item = 中间们[idx];
      const maxSim = maxSimArr[idx];
      let effective = item.融合分;
      if (mmrPenalty > 0 && maxSim >= mmrThreshold) {
        const excess = Math.min(1, (maxSim - mmrThreshold) / (1 - mmrThreshold + 1e-6));
        const penaltyScale = mmrPenalty * (0.45 + 0.55 * excess);
        effective = item.融合分 * (1 - penaltyScale);
      }
      if (
        effective > bestScore ||
        (effective === bestScore && bestIdx >= 0 && 中间们[idx].条.结束楼层 > 中间们[bestIdx].条.结束楼层)
      ) {
        bestScore = effective;
        bestIdx = idx;
      }
    }

    if (bestIdx < 0) break;
    remaining.delete(bestIdx);
    if (候选明细们.length + 1 < limit) {
      const bestBigrams = bigramSets[bestIdx];
      for (const idx of remaining) {
        const sim = 计算Jaccard(bigramSets[idx], bestBigrams);
        if (sim > maxSimArr[idx]) maxSimArr[idx] = sim;
      }
    }

    const item = 中间们[bestIdx];
    const 总分 = Number(Math.max(0, Math.min(1, bestScore)).toFixed(6));
    候选明细们.push({
      编码: item.编码,
      条: item.条,
      总分,
      实体分: Number(item.实体分.toFixed(6)),
      bm25分: Number(item.bm25分.toFixed(6)),
      概念分: Number(item.概念分.toFixed(6)),
      图谱分: Number(item.图谱分.toFixed(6)),
      先验分: Number(item.先验分.toFixed(6)),
      共现边数: item.共现边数,
      命中概念: item.命中概念,
      命中实体: item.命中实体,
    });
  }

  const 分表 = new Map<string, number>();
  for (const c of 候选明细们) 分表.set(c.编码, c.总分);
  for (const idx of remaining) 分表.set(中间们[idx].编码, Number(Math.max(0, Math.min(1, 中间们[idx].融合分)).toFixed(6)));

  return {
    分表,
    候选们: 候选明细们,
    池摘要: {
      实体数: pool.实体表.size,
      概念数: pool.概念表.size,
      边数: pool.边总数,
    },
  };
}

/** 挑选高置信早期记忆直接预调档进纪要块（跳过最新条数与已排除编码，按总分门槛与 MMR 选 Top-N） */
export function 挑高置信预调档(
  记忆们: readonly 扩展导演记忆条[],
  查询: 混合召回查询,
  账本?: 导演账本 | null,
  选项: 预调档选项 = {},
): 混合召回候选明细[] {
  if (!记忆们.length) return [];
  const 上限 = Math.max(0, Math.floor(选项.上限 ?? 4));
  if (上限 === 0) return [];
  const 最低分 = Number.isFinite(选项.最低分) ? (选项.最低分 as number) : 0.28;
  const 跳过最新条数 = Math.max(0, Math.floor(选项.跳过最新条数 ?? 2));

  const 按时间排 = [...记忆们].sort(
    (a, b) => a.结束楼层 - b.结束楼层 || a.起始楼层 - b.起始楼层 || a.编码.localeCompare(b.编码),
  );
  const 排除集 = new Set<string>();
  for (const raw of 选项.排除编码 ?? []) {
    const norm = 归一引用(raw);
    if (norm) 排除集.add(norm);
  }
  if (跳过最新条数 > 0) {
    for (const 最新条 of 按时间排.slice(-跳过最新条数)) {
      排除集.add(归一引用(最新条.编码));
    }
  }

  const 候选们 = 按时间排.filter(条 => !排除集.has(归一引用(条.编码)));
  if (!候选们.length) return [];

  // 用全量记忆构建可置信池以保留完整 IDF 与共现图上下文
  const 全量池 = 构建导演可置信池(按时间排, 账本);
  const 打分结果 = 混合算法打分(候选们, 查询, 账本, { 池: 全量池, limit: 上限 });
  return 打分结果.候选们.filter(item => item.总分 >= 最低分).slice(0, 上限);
}
