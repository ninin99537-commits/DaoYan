// 剧情导演 · 内置编剧记忆（P8p/P8q，2026-12-02）
// ---------------------------------------------------------------------------
// 为什么要有它：
//   1. 不用 ACU 的用户在没有外部记忆插件时，既需要长线事实记忆，也需要避免「缺 AM 编码导致证据守卫卡死」；
//   2. 给导演看的记忆与给主 AI 看的纪要天然不同：不需要 800 字环境描写与大段台词复述，
//      只需要 50 字索引行 + 120~200 字编剧专用事实卡（人物行动、承诺/债务、筹码/隐秘、破绽、硬数字、谁不在场）。
//
// 五条设计纪律：
//   ① **只给导演看，绝不写进主 AI 世界书**（不污染主 AI 上下文与世界观）；
//   ② **随楼层快照落盘 + 源楼层内容指纹校验**（删楼/重生成/重 roll(Swipe) 自动中止或丢弃过期结果，绝不串写或剧透未来）；
//   ③ **出窗异步压缩**（导演每轮本就直读最近 N 层正文，只在旧楼层滚出直读窗口且攒够批大小时后台调用记忆 AI，零串行延迟）；
//   ④ **编码 `DM0001` 无缝复用两级记忆通道**（`记忆检索器` 同接口，选证/证据链/待读队列/回收门槛零改造复用）；
//   ⑤ **失败熔断与冷却**（独立快模型填错 Key/地址挂掉时连败 3 次自动冷却 5 分钟，避免每轮静默空打，并在设置页可见）。
import json5 from 'json5';
import { 去信封 } from '../共用/去信封';
import { createTextFilter } from '../共用/楼层标签过滤';
import { chatCompletion } from './api';
import type { Host } from './host';
import type { ApiConfig, EmbeddingApiConfig, Settings, 导演记忆条 } from './schema';
import {
  归一引用,
  type 记忆检索器,
  type 索引项,
  type 详细纪要,
  type 缺失引用,
  type 检索诊断,
} from './记忆检索';
import {
  动态目录上限,
  近期保底条数,
  挑选动态索引目录,
  计算早期向量相似度,
  后台补算记忆向量,
  向量接口已启用,
  type 动态召回查询,
  type 向量请求器,
} from './记忆向量';

/** 喂给导演的索引目录展示上限（与 ACU 蓝灯 250 条同口径；底层 DM 记忆本体全量保留、按编号随时直读，永不删除） */
export const 索引展示上限 = 动态目录上限;
/** 单次后台压缩最多合并几条滚出窗口的 AI 回复（避免中途开启时一次灌几十楼爆上下文） */
export const 单次压缩最大条数 = 4;
/** 后台记忆压缩连续失败多少次进入冷却熔断 */
export const 记忆失败熔断阈值 = 3;
/** 记忆压缩熔断冷却时长（5 分钟） */
export const 记忆失败冷却毫秒 = 5 * 60 * 1000;

/** 编剧事实卡的表格列头（与 ACU 包裹列头同构，方便导演模型统一理解） */
export const 内置记忆列头 = '| 时间跨度 | 楼层范围 | 编剧事实卡 | 涉及角色 | 编码索引 |\n|---|---|---|---|---|';

/**
 * 解析记忆 AI 实际使用的接口配置：
 *   - 未开启 `独立配置`：完整继承主导演接口（含最大token，避免把推理模型压成 4096 导致空正文），仅温度收紧为记忆温度(0.2)；
 *   - 开启 `独立配置`：地址/密钥/模型留空时自动回落主导演接口（只想换便宜快模型时只需改模型名，不必重复贴地址和密钥）。
 */
export function 解析记忆接口配置(设置: Settings): ApiConfig {
  const 主 = 设置.接口;
  const 记 = 设置.记忆接口;
  if (!记?.独立配置) {
    return {
      ...主,
      温度: 记?.温度 ?? 0.2,
    };
  }
  return {
    地址: String(记.地址 ?? '').trim() || 主.地址,
    密钥: String(记.密钥 ?? '').trim() || 主.密钥,
    模型: String(记.模型 ?? '').trim() || 主.模型,
    模型列表: 记.模型列表 ?? [],
    流式: !!记.流式,
    直连: 记.直连跟随主接口 !== false ? !!主.直连 : (记.直连 ?? true),
    温度: 记.温度 ?? 0.2,
    对账温度: 记.温度 ?? 0.2,
    最大token: Number(记.最大token) > 0 ? Number(记.最大token) : 主.最大token,
  };
}

/** 签发下一个单调递增的 DM 编码（DM0001, DM0002 ...） */
export function 签发下一个DM编码(已有记忆: 导演记忆条[] = []): string {
  let 最大 = 0;
  for (const 条 of 已有记忆) {
    const m = /^DM(\d+)$/i.exec(String(条?.编码 ?? '').trim());
    if (m) 最大 = Math.max(最大, Number(m[1]) || 0);
  }
  return `DM${String(最大 + 1).padStart(4, '0')}`;
}

/**
 * 合并导演内置记忆（纯函数）：
 *   - 若给出 `最大楼层`（含 0，表示删到只剩开场白），丢弃 `结束楼层 > 最大楼层` 的未来条目（删楼回滚护栏）；
 *   - 若给出 `清空层 > 0`，丢弃 `结束楼层 <= 清空层` 的历史条目（与批次起点一致）；
 *   - 按 `起始楼层..结束楼层` 与 `编码` 去重，编码冲突时自动顺延新号；
 *   - 按 `结束楼层` 升序排列，超上限时保留最新 250 条。
 */
export function 合并内置记忆(
  旧列表: 导演记忆条[] | undefined,
  新条们: 导演记忆条[] | undefined,
  最大楼层?: number,
  清空层?: number,
): 导演记忆条[] {
  const 有上限 = typeof 最大楼层 === 'number' && Number.isFinite(最大楼层) && 最大楼层 >= 0;
  const 下限 = typeof 清空层 === 'number' && Number.isFinite(清空层) && 清空层 > 0 ? 清空层 : 0;
  const 结果: 导演记忆条[] = [];
  const 范围集 = new Set<string>();
  const 编码集 = new Set<string>();

  const 纳入 = (源: 导演记忆条 | undefined, 允许重编号: boolean) => {
    if (!源 || typeof 源 !== 'object') return;
    const 起 = Math.max(0, Number(源.起始楼层) || 0);
    const 止 = Math.max(起, Number(源.结束楼层) || 0);
    if (有上限 && 止 > (最大楼层 as number)) return;
    if (下限 > 0 && 止 <= 下限) return;
    const 概览 = String(源.概览 ?? '').trim();
    const 事实卡 = String(源.事实卡 ?? '').trim();
    if (!概览 && !事实卡) return;
    const 范围键 = `${起}-${止}`;
    if (起 > 0 && 范围集.has(范围键)) return;

    let 编码 = 归一引用(源.编码);
    if (!编码 || (编码集.has(编码) && 允许重编号)) {
      编码 = 签发下一个DM编码(结果);
    } else if (编码集.has(编码)) {
      return;
    }

    const 角色 = Array.isArray(源.涉及角色)
      ? [...new Set(源.涉及角色.map(x => String(x ?? '').trim()).filter(Boolean))]
      : [];
    if (起 > 0) 范围集.add(范围键);
    编码集.add(编码);
    结果.push({
      编码,
      起始楼层: 起,
      结束楼层: 止,
      时间跨度: String(源.时间跨度 ?? '').trim() || (起 > 0 ? (止 > 起 ? `第${起}~${止}楼` : `第${起}楼`) : ''),
      概览: 概览 || 事实卡.slice(0, 70),
      事实卡: 事实卡 || 概览,
      ...(角色.length > 0 ? { 涉及角色: 角色 } : {}),
    });
  };

  for (const 旧 of 旧列表 ?? []) 纳入(旧, false);
  for (const 新 of 新条们 ?? []) 纳入(新, true);
  结果.sort((a, b) => a.结束楼层 - b.结束楼层 || a.起始楼层 - b.起始楼层 || a.编码.localeCompare(b.编码));
  // 全量保留（不再裁掉早期 DM0001，防止超长局老伏笔失去源证据；索引目录另行按 索引展示上限 控制）
  return 结果;
}

export interface 内置记忆检索选项 {
  /** 本轮当前剧情 + 活跃账本构造的动态召回查询（>250 条时用于早期池相关性召回） */
  查询?: 动态召回查询;
  /** 可选 Embedding 向量接口配置（未启用或超时自动退回纯本地角色+BM25） */
  向量接口?: EmbeddingApiConfig;
  /** 仅供单测注入假向量请求器 */
  向量请求器?: 向量请求器;
  /** 诊断回调：报告本轮实际生效的召回模式 */
  报告模式?: (模式: '全量' | '本地BM25' | '向量混合', 早期召回数: number) => void;
}

/**
 * 把 `导演账本.内置记忆` 包装成与 ACU 同接口的 `记忆检索器`：
 *   - ≤ 250 条：全量进索引目录；
 *   - > 250 条：最近 150 条保底 + 账本已引用早期 DM 保底 + 早期池动态召回 ~100 条（纯本地角色+BM25，或配向量后 RRF 混合），最后按时间升序输出；
 *   - `按引用读取` 始终在**全量**库中直读完整事实卡，哪怕早于 1,000 楼也不丢。
 */
export function 建内置记忆检索器(
  记忆们: 导演记忆条[] = [],
  选项: 内置记忆检索选项 = {},
): 记忆检索器 {
  const 规范列表 = 合并内置记忆(记忆们, []);
  const 按编码 = new Map<string, 导演记忆条>(规范列表.map(条 => [归一引用(条.编码), 条]));

  const 构诊断 = (目录列表: 导演记忆条[], 标签 = '导演内置记忆'): 检索诊断 => ({
    扫描书: ['导演内置记忆'],
    索引来源: 目录列表.length > 0 ? [标签] : [],
    索引原文长度: 目录列表.reduce((总, 条) => 总 + 条.概览.length + 条.时间跨度.length + 条.编码.length + 12, 0),
    索引条数: 目录列表.length,
    看过条目数: 规范列表.length,
    歧义引用: [],
    无关键词条目: [],
    读取失败: [],
  });

  return {
    async 读当前索引() {
      let 目录列表 = 规范列表;
      let 模式: '全量' | '本地BM25' | '向量混合' = '全量';
      let 早期召回数 = 0;

      if (规范列表.length > 索引展示上限) {
        const 早期池 = 规范列表.slice(0, Math.max(0, 规范列表.length - 近期保底条数));
        const 向量分 =
          选项.向量接口?.启用 && 选项.查询?.查询文本
            ? await 计算早期向量相似度(早期池, 选项.查询.查询文本, 选项.向量接口, {
                请求器: 选项.向量请求器,
              })
            : undefined;
        const 动态结果 = 挑选动态索引目录(规范列表, 选项.查询, {
          上限: 索引展示上限,
          近期保底: 近期保底条数,
          向量分,
        });
        目录列表 = 动态结果.目录;
        模式 = 动态结果.模式;
        早期召回数 = 动态结果.早期召回数;
      }

      选项.报告模式?.(模式, 早期召回数);
      const 来源标签 =
        模式 === '向量混合'
          ? '导演内置记忆·向量混合'
          : 模式 === '本地BM25'
            ? '导演内置记忆·动态BM25'
            : '导演内置记忆';

      const 索引: 索引项[] = 目录列表.map(条 => ({
        记忆引用: 条.编码,
        时间跨度: 条.时间跨度 || `第${条.起始楼层}~${条.结束楼层}楼`,
        概览: 条.概览,
      }));
      return { 索引, 诊断: 构诊断(目录列表, 来源标签) };
    },
    async 按引用读取(引用们: string[]) {
      const 已找到: 详细纪要[] = [];
      const 缺失: 缺失引用[] = [];
      const 重复: string[] = [];
      const 见过 = new Set<string>();
      for (const 原始 of 引用们) {
        const ref = 归一引用(原始);
        if (!ref) continue;
        if (见过.has(ref)) {
          重复.push(ref);
          continue;
        }
        见过.add(ref);
        const 命中 = 按编码.get(ref);
        if (!命中) {
          缺失.push({ 引用: ref, 原因: `导演内置记忆中未找到 ${ref}` });
          continue;
        }
        const 楼层段 = 命中.结束楼层 > 命中.起始楼层 ? `#${命中.起始楼层}~#${命中.结束楼层}` : `#${命中.起始楼层}`;
        const 角色段 = (命中.涉及角色 ?? []).join('、') || '—';
        const 清洗单元 = (s: string) => String(s ?? '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').trim();
        const 正文 = `| ${清洗单元(命中.时间跨度)} | ${楼层段} | ${清洗单元(命中.事实卡)} | ${清洗单元(角色段)} | ${命中.编码} |`;
        已找到.push({
          记忆引用: 命中.编码,
          书名: '导演内置记忆',
          条目名: `导演记忆-${命中.编码}`,
          关键词: [命中.编码],
          正文,
          列头: 内置记忆列头,
        });
      }
      return { 已找到, 缺失, 重复, 诊断: 构诊断(规范列表) };
    },
  };
}

// ---------------------------------------------------------------------------
// 源楼层内容指纹（P8q：防止删楼重生成 / Swipe 重 roll 导致旧剧情压缩串写新剧情）
// ---------------------------------------------------------------------------

export interface 楼层指纹 {
  楼层: number;
  指纹: string;
}

/** 轻量稳定内容指纹（长度 + FNV-1a 32位哈希 + 首尾片段），足以识别删楼重生成与 Swipe 改写 */
export function 文本指纹(text: string): string {
  const s = String(text ?? '').trim();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${s.length}:${(h >>> 0).toString(16)}`;
}

export function 计算批次指纹(楼层们: 待压缩楼层[]): 楼层指纹[] {
  return 楼层们.map(项 => ({ 楼层: 项.楼层, 指纹: 文本指纹(项.正文) }));
}

/** 落盘前重读对应楼层并比对指纹：任意源楼层被删除、隐藏、重生成或 Swipe 后内容变了都返回 false */
export function 核验批次指纹未变(
  host: Pick<Host, 'chat'>,
  设置: Settings,
  原指纹: 楼层指纹[],
): boolean {
  if (原指纹.length === 0) return false;
  const filter = createTextFilter(设置.标签);
  for (const 项 of 原指纹) {
    let msgs: any[];
    try {
      msgs = host.chat.messages(项.楼层);
    } catch {
      return false;
    }
    const m = msgs?.[0];
    if (!m || m.role !== 'assistant' || m.is_hidden) return false;
    const 现指纹 = 文本指纹(filter(m.message).trim());
    if (现指纹 !== 项.指纹) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// 出窗批次计算 + 记忆 AI 提示词 + 结果解析（全部纯函数，可脱离酒馆单测）
// ---------------------------------------------------------------------------

export interface 待压缩楼层 {
  楼层: number;
  用户输入?: string;
  正文: string;
}

export interface 待压缩批次 {
  楼层们: 待压缩楼层[];
  起始楼层: number;
  结束楼层: number;
  编码: string;
}

/**
 * 计算这一轮是否有“已经滚出最近直读窗口、且尚未被内置记忆覆盖”的旧楼层批次需要压缩。
 *   - 最新 `直读窗口数` 条 AI 回复由导演直接读原文，不重复压缩；
 *   - 只有滚出窗口且未覆盖的条数 >= `批大小` 时才触发压缩；
 *   - 单次最多压 `max(批大小, 单次压缩最大条数)` 条，避免中途开启时单次请求过大。
 */
export function 计算待压缩批次(
  ai楼层们: 待压缩楼层[],
  已有记忆: 导演记忆条[] | undefined,
  参数: { 直读窗口数: number; 批大小: number; 清空层?: number },
): 待压缩批次 | null {
  const 窗口 = Math.max(1, Math.round(参数.直读窗口数 || 3));
  const 批大小 = Math.max(1, Math.round(参数.批大小 || 2));
  const 清空层 = Math.max(0, Number(参数.清空层) || 0);
  const 有效楼层 = [...ai楼层们]
    .filter(x => x.楼层 > 清空层 && String(x.正文 ?? '').trim().length > 0)
    .sort((a, b) => a.楼层 - b.楼层);
  if (有效楼层.length <= 窗口) return null;

  const 已有 = 已有记忆 ?? [];
  const 滚出候选 = 有效楼层.slice(0, 有效楼层.length - 窗口);
  const 连续未覆盖段们: 待压缩楼层[][] = [];
  let 当前段: 待压缩楼层[] = [];
  for (const 楼 of 滚出候选) {
    const 已覆盖 = 已有.some(条 => 条.起始楼层 <= 楼.楼层 && 楼.楼层 <= 条.结束楼层);
    if (已覆盖) {
      if (当前段.length > 0) {
        连续未覆盖段们.push(当前段);
        当前段 = [];
      }
    } else {
      当前段.push(楼);
    }
  }
  if (当前段.length > 0) 连续未覆盖段们.push(当前段);

  const 命中段 = 连续未覆盖段们.find(段 => 段.length >= 批大小);
  if (!命中段) return null;

  const 单批上限 = Math.max(批大小, 单次压缩最大条数);
  const 选中 = 命中段.slice(0, 单批上限);
  return {
    楼层们: 选中,
    起始楼层: 选中[0].楼层,
    结束楼层: 选中[选中.length - 1].楼层,
    编码: 签发下一个DM编码(已有记忆),
  };
}

/** 构造发给独立记忆 AI 的精简提示词（专供编剧视角的高密度事实提取，不写环境废话） */
export function 构造记忆压缩提示词(
  批次: 待压缩批次,
  上下文: { 当前时间文本?: string; 主角名?: string } = {},
): { role: 'system' | 'user'; content: string }[] {
  const 片段文本 = 批次.楼层们
    .map(项 => {
      const 头部 = `【AI 正文第 #${项.楼层} 楼】`;
      const 玩家 = 项.用户输入 ? `玩家行动：${项.用户输入}\n` : '';
      return `${头部}\n${玩家}正文：\n${项.正文}`;
    })
    .join('\n\n---\n\n');

  const system = `你是「剧情导演」的专用编剧速记员。你的输出**只给导演看，绝不给正文主 AI 看**。
请把给定的若干楼层剧情压缩成一条高密度编剧事实卡，严格只记录正文里真实发生的硬事实，禁止脑补未发生的剧情。

输出要求：只输出一个紧凑的 JSON 对象，不要 markdown 围栏、不要解释文字：
{
  "时间跨度": "故事内时间（如 第2天 巳时，无明确时间可写 第${批次.起始楼层}~${批次.结束楼层}楼）",
  "概览": "50~80字一句高密度概览：谁在何处做了什么关键事、得到什么结果或留下什么悬念",
  "事实卡": "200~380字编剧专用硬事实（宁可稍详勿失真，省略纯景物与抒情，完整保留：①关键行动、交锋与结果；②立下的承诺/债务/交易/死线；③暴露的破绽/秘密/隐瞒；④所有具体数字、金额物价、物件、人名官职与关键原话；⑤明确指出哪些相关角色当时不在场或不知情）",
  "涉及角色": ["角色1", "角色2"]
}`;

  const user = `${上下文.主角名 ? `主角：${上下文.主角名}\n` : ''}${上下文.当前时间文本 ? `参考故事时间（仅作大致锚点，若正文另有明确时间一律以正文为准）：${上下文.当前时间文本}\n` : ''}待归档楼层范围：第 #${批次.起始楼层} 楼 ~ 第 #${批次.结束楼层} 楼（归档编号 ${批次.编码}）

${片段文本}

请输出紧凑 JSON。`;

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/** 从记忆 AI 原始返回文本中解析 `导演记忆条`（兼容围栏/思考块/中英别名，失败返回 null 不抛错） */
export function 解析记忆压缩结果(rawText: string, 批次: 待压缩批次): 导演记忆条 | null {
  const 清理 = 去信封(String(rawText ?? '')).trim();
  if (!清理) return null;

  const 起点 = 清理.indexOf('{');
  const 终点 = 清理.lastIndexOf('}');
  const 候选串 = 起点 >= 0 && 终点 > 起点 ? 清理.slice(起点, 终点 + 1) : 清理;

  let obj: any = null;
  try {
    obj = JSON.parse(候选串);
  } catch {
    try {
      obj = json5.parse(候选串);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;

  const 概览 = String(obj.概览 ?? obj.摘要 ?? obj.概要 ?? obj.summary ?? '').trim();
  const 事实卡 = String(obj.事实卡 ?? obj.详情 ?? obj.纪要 ?? obj.事实 ?? obj.details ?? obj.facts ?? '').trim();
  if (!概览 && !事实卡) return null;

  const 时间跨度 =
    String(obj.时间跨度 ?? obj.时间 ?? obj.time ?? '').trim() ||
    (批次.结束楼层 > 批次.起始楼层 ? `第${批次.起始楼层}~${批次.结束楼层}楼` : `第${批次.起始楼层}楼`);
  const 原始角色 = obj.涉及角色 ?? obj.角色 ?? obj.characters;
  const 涉及角色: string[] = Array.isArray(原始角色)
    ? [...new Set<string>(原始角色.map((x: unknown) => String(x ?? '').trim()).filter(Boolean))]
    : [];

  return {
    编码: 批次.编码,
    起始楼层: 批次.起始楼层,
    结束楼层: 批次.结束楼层,
    时间跨度,
    概览: 概览 || 事实卡.slice(0, 75),
    事实卡: 事实卡 || 概览,
    ...(涉及角色.length > 0 ? { 涉及角色 } : {}),
  };
}

// ---------------------------------------------------------------------------
// 后台异步压缩协调器（AbortController 中止 + 内容指纹防串写 + 非破坏读池 + 失败熔断冷却）
// ---------------------------------------------------------------------------

export interface 记忆运行状态 {
  压缩中: boolean;
  连续失败次数: number;
  最近失败原因: string;
  冷却至: number;
}

let 异步压缩进行中 = false;
let 当前压缩控制器: AbortController | null = null;
let 连续失败次数 = 0;
let 最近失败原因 = '';
let 冷却至 = 0;
const 待合并记忆池 = new Map<string, 导演记忆条[]>();

/** 读取当前内置记忆压缩运行状态与失败熔断信息（供设置页提示与测试诊断） */
export function 读记忆运行状态(): 记忆运行状态 {
  return {
    压缩中: 异步压缩进行中,
    连续失败次数,
    最近失败原因,
    冷却至,
  };
}

/** 记忆压缩是否处于熔断冷却期 */
export function 记忆在冷却中(现在 = Date.now()): boolean {
  return 连续失败次数 >= 记忆失败熔断阈值 && 现在 < 冷却至;
}

/** 记录一次记忆压缩失败（达阈值自动进入冷却，避免坏 Key/坏模型每轮后台空打） */
export function 记记忆压缩失败(原因: string, 现在 = Date.now()): 记忆运行状态 {
  连续失败次数 += 1;
  最近失败原因 = String(原因 ?? '').trim().slice(0, 200);
  if (连续失败次数 >= 记忆失败熔断阈值) {
    冷却至 = 现在 + 记忆失败冷却毫秒;
  }
  return 读记忆运行状态();
}

/** 清零记忆失败熔断（成功压缩、切换聊天、或用户在设置页测试/重置后调用） */
export function 重置记忆失败状态(): void {
  连续失败次数 = 0;
  最近失败原因 = '';
  冷却至 = 0;
}

/** 当前是否有后台记忆压缩任务正在执行 */
export function 记忆压缩中(): boolean {
  return 异步压缩进行中;
}

/** 中止当前在途的后台记忆压缩与手动补压请求（切聊天 / 删楼 / Swipe / 清空账本时调用） */
export function 中止内置记忆压缩(原因 = '楼层或聊天已变更'): void {
  if (当前压缩控制器) {
    try {
      当前压缩控制器.abort();
      console.info(`[剧情导演·内置记忆] 已中止在途后台压缩（${原因}）`);
    } catch {
      // 忽略
    }
    当前压缩控制器 = null;
  }
  if (手动补压控制器) {
    try {
      手动补压控制器.abort();
      console.info(`[剧情导演·内置记忆] 已中止手动历史补压（${原因}）`);
    } catch {
      // 忽略
    }
    手动补压控制器 = null;
  }
}

/** 把一条记忆安全放回某聊天的待合并池（去重） */
export function 入队待合并内置记忆(chatId: string, 条: 导演记忆条): void {
  const 键 = String(chatId ?? '').trim();
  if (!键) return;
  const 池 = 待合并记忆池.get(键) ?? [];
  const 新池 = 合并内置记忆(池, [条]);
  待合并记忆池.set(键, 新池);
}

/**
 * **非破坏**读取某聊天的待合并记忆（P8q 修复：不再在主流程开头提前弹出，
 * 避免遇到「已剧终」早退、取料失败或主请求异常时永久丢失已压好的记忆）。
 */
export function 读取待合并内置记忆(chatId: string, 最大楼层?: number, 清空层?: number): 导演记忆条[] {
  const 键 = String(chatId ?? '').trim();
  if (!键) return [];
  const 列 = 待合并记忆池.get(键);
  if (!列 || 列.length === 0) return [];
  return 合并内置记忆(列, [], 最大楼层, 清空层);
}

/** 仅在快照真正落盘成功后，从待合并池移除对应楼层范围已落盘的记忆 */
export function 移除已合并内置记忆(chatId: string, 已落盘列表: 导演记忆条[]): void {
  const 键 = String(chatId ?? '').trim();
  if (!键) return;
  const 列 = 待合并记忆池.get(键);
  if (!列 || 列.length === 0) return;
  const 已落范围 = new Set(已落盘列表.map(x => `${x.起始楼层}-${x.结束楼层}`));
  const 剩余 = 列.filter(x => !已落范围.has(`${x.起始楼层}-${x.结束楼层}`));
  if (剩余.length > 0) 待合并记忆池.set(键, 剩余);
  else 待合并记忆池.delete(键);
}

/** 取出并清空某聊天里已压缩完成的记忆条（兼容保留） */
export function 消费待合并内置记忆(chatId: string, 最大楼层?: number, 清空层?: number): 导演记忆条[] {
  const 键 = String(chatId ?? '').trim();
  if (!键) return [];
  const 结果 = 读取待合并内置记忆(键, 最大楼层, 清空层);
  待合并记忆池.delete(键);
  return 结果;
}

/** 删楼 / Swipe 后同步裁剪待合并池：仅保留 `结束楼层 <= 最大保留楼层` 的记录 */
export function 裁剪待合并内置记忆(chatId: string, 最大保留楼层: number): void {
  const 键 = String(chatId ?? '').trim();
  if (!键 || !Number.isFinite(最大保留楼层)) return;
  const 列 = 待合并记忆池.get(键);
  if (!列 || 列.length === 0) return;
  const 限 = Math.floor(最大保留楼层);
  const 保留 = 列.filter(x => x.结束楼层 <= 限);
  if (保留.length > 0) 待合并记忆池.set(键, 保留);
  else 待合并记忆池.delete(键);
}

/** 清空某聊天（或全部）的待合并记忆缓冲，同时中止在途压缩（清空账本时调用） */
export function 清空待合并内置记忆(chatId?: string): void {
  中止内置记忆压缩('清空账本');
  if (chatId) 待合并记忆池.delete(String(chatId).trim());
  else 待合并记忆池.clear();
}

/** 从宿主聊天记录里收集截至 `锚点楼层` 的所有 AI 回复（经标签过滤，附带前一条用户行动） */
export function 收集可压缩AI楼层(
  host: Pick<Host, 'chat'>,
  设置: Settings,
  锚点楼层: number,
  清空层: number,
): 待压缩楼层[] {
  const all = host.chat.messages(`0-${锚点楼层}`);
  const filter = createTextFilter(设置.标签);
  const out: 待压缩楼层[] = [];
  for (let i = 0; i < all.length; i++) {
    const m = all[i];
    if (!m || m.role !== 'assistant' || m.is_hidden) continue;
    if (m.message_id <= 清空层 || m.message_id > 锚点楼层) continue;
    const 正文 = filter(m.message).trim();
    if (!正文) continue;
    let 用户输入 = '';
    for (let j = i - 1; j >= 0; j--) {
      if (all[j]?.role === 'user' && !all[j]?.is_hidden) {
        用户输入 = filter(all[j].message).trim().slice(0, 300);
        break;
      }
      if (all[j]?.role === 'assistant') break;
    }
    out.push({ 楼层: m.message_id, ...(用户输入 ? { 用户输入 } : {}), 正文 });
  }
  return out;
}

export interface 异步压缩输入 {
  host: Pick<Host, 'chat'>;
  设置: Settings;
  chatId: string;
  锚点楼层: number;
  清空层: number;
  已有记忆: 导演记忆条[];
  当前时间文本?: string;
  主角名?: string;
  /** 正在跑导演推进时由调用方返回 true，此时只放入待合并池，不抢写快照 */
  正在推进: () => boolean;
  /** 不在推进中且未切聊/未删楼/指纹一致时，把新记忆安全落盘并同步到界面 store；返回是否落盘成功 */
  安全落盘: (新条: 导演记忆条) => boolean;
  /** 可选自定义发请求函数（仅供单测注入假响应，生产默认走 chatCompletion） */
  发请求?: (messages: { role: 'system' | 'user'; content: string }[], signal: AbortSignal) => Promise<string>;
}

/**
 * 触发一次后台异步内置记忆压缩（fire-and-forget，不阻塞主导演轮次）。
 * 返回 Promise 仅用于测试或诊断，生产调用方无需 await。
 */
export async function 触发异步内置记忆压缩(输入: 异步压缩输入): Promise<导演记忆条 | null> {
  if (异步压缩进行中) return null;
  const 规范聊ID = String(输入.chatId ?? '').trim();
  // P8q：空 chatId（未持久化草稿）不启动压缩，防止跨对话拦截失效
  if (!规范聊ID) return null;
  // P8q：失败熔断冷却期内不再后台空打
  if (记忆在冷却中()) {
    console.warn(`[剧情导演·内置记忆] 连续失败 ${连续失败次数} 次处于冷却期，本次跳过（可在设置页「导演记忆」测试或重置）`);
    return null;
  }

  const { host, 设置, 锚点楼层, 清空层 } = 输入;
  const ai楼层们 = 收集可压缩AI楼层(host, 设置, 锚点楼层, 清空层);
  const 批次 = 计算待压缩批次(ai楼层们, 输入.已有记忆, {
    直读窗口数: 设置.导演.读取最近回复数,
    批大小: 设置.导演.记忆压缩批大小,
    清空层,
  });
  if (!批次) return null;

  const 源指纹 = 计算批次指纹(批次.楼层们);
  const 记忆配置 = 解析记忆接口配置(设置);
  const messages = 构造记忆压缩提示词(批次, {
    当前时间文本: 输入.当前时间文本,
    主角名: 输入.主角名,
  });

  const controller = new AbortController();
  当前压缩控制器 = controller;
  异步压缩进行中 = true;
  console.info(
    `[剧情导演·内置记忆] 后台异步压缩 #${批次.起始楼层}~#${批次.结束楼层} → ${批次.编码}（模型=${记忆配置.模型 || '未选'}）`,
  );
  try {
    const raw = 输入.发请求
      ? await 输入.发请求(messages, controller.signal)
      : await chatCompletion(messages, {
          config: 记忆配置,
          temperature: 记忆配置.温度,
          max_tokens: 记忆配置.最大token,
          signal: controller.signal,
          标签: '剧情导演·内置记忆',
        });

    if (controller.signal.aborted) {
      console.info('[剧情导演·内置记忆] 压缩请求已中止，丢弃返回结果');
      return null;
    }

    const 条 = 解析记忆压缩结果(raw, 批次);
    if (!条) {
      记记忆压缩失败('记忆 AI 返回内容无法解析为合法 JSON');
      console.warn(`[剧情导演·内置记忆] 压缩返回无法解析为 JSON（连续失败 ${连续失败次数} 次）`);
      return null;
    }

    // 严格跨聊天防护（两侧均非空且必须严格相等）
    const 此刻聊 = String(host.chat.currentChatId() ?? '').trim();
    if (!此刻聊 || 此刻聊 !== 规范聊ID) {
      console.info('[剧情导演·内置记忆] 压缩完成时已切换聊天，丢弃过期结果');
      return null;
    }
    const 此刻末层 = host.chat.lastMessageId();
    if (此刻末层 < 0 || 条.结束楼层 > 此刻末层) {
      console.info(`[剧情导演·内置记忆] 楼层 #${条.结束楼层} 已被删除（当前末层 #${此刻末层}），丢弃过期记忆`);
      return null;
    }
    // P8q 核心防串写：比对源楼层内容指纹 —— 删楼重生成或重 roll(Swipe) 即使楼层号相同也会立刻识破并丢弃！
    if (!核验批次指纹未变(host, 设置, 源指纹)) {
      console.info(`[剧情导演·内置记忆] 源楼层 #${条.起始楼层}~#${条.结束楼层} 内容已变（删楼重生成或重 roll），丢弃旧剧情记忆`);
      return null;
    }

    // 成功拿到合法且未过期的记忆 → 清零失败熔断
    重置记忆失败状态();

    // P8r：若启用了向量接口，后台顺手把刚压好的 DM 向量化并缓存进 IndexedDB（不阻塞落盘）
    if (向量接口已启用(设置)) {
      void 后台补算记忆向量([条], 设置.向量接口);
    }

    if (输入.正在推进()) {
      入队待合并内置记忆(规范聊ID, 条);
      console.info(`[剧情导演·内置记忆] ${条.编码} 已暂存待合并池（将在当前推进落盘时并入）`);
    } else {
      const 已落盘 = 输入.安全落盘(条);
      if (!已落盘) {
        入队待合并内置记忆(规范聊ID, 条);
        console.warn(`[剧情导演·内置记忆] ${条.编码} 暂未写入楼层快照，已保留在待合并池等待下轮落盘`);
      } else {
        console.info(`[剧情导演·内置记忆] 已归档 ${条.编码}（#${条.起始楼层}~#${条.结束楼层}，${条.事实卡.length} 字）`);
      }
    }
    return 条;
  } catch (error) {
    if (controller.signal.aborted) {
      console.info('[剧情导演·内置记忆] 后台压缩已随事件中止（不计入失败熔断）');
      return null;
    }
    const 原因 = error instanceof Error ? error.message : String(error);
    记记忆压缩失败(原因);
    console.warn(
      `[剧情导演·内置记忆] 后台压缩失败（连续 ${连续失败次数} 次，不影响导演主流程）:`,
      原因,
    );
    return null;
  } finally {
    if (当前压缩控制器 === controller) 当前压缩控制器 = null;
    异步压缩进行中 = false;
  }
}

// ---------------------------------------------------------------------------
// 手动区间补压历史楼层（P8s：支持指定起止楼层、严格按批大小、每批实时落盘、断点续补与随时停止）
// ---------------------------------------------------------------------------

let 手动补压进行中 = false;
let 手动补压控制器: AbortController | null = null;

export function 手动补压是否进行中(): boolean {
  return 手动补压进行中;
}

export function 停止手动补压(): boolean {
  if (!手动补压控制器) return false;
  try {
    手动补压控制器.abort();
  } catch {
    // 忽略
  }
  return true;
}

/** 收集指定楼层区间 [起始楼层, 结束楼层] 内的所有非隐藏 AI 回复（并自动附带前一条用户行动） */
export function 收集区间AI楼层(
  host: Pick<Host, 'chat'>,
  设置: Settings,
  起始楼层: number,
  结束楼层: number,
): 待压缩楼层[] {
  const 末层 = host.chat.lastMessageId();
  if (末层 < 0) return [];
  const 起 = Math.max(0, Math.min(末层, Math.floor(起始楼层)));
  const 止 = Math.max(起, Math.min(末层, Math.floor(结束楼层)));
  // 往前多读 1 层，保证起始 AI 楼前面紧邻的用户发言也能作为行动上下文带上
  const 读起 = Math.max(0, 起 - 1);
  const all = host.chat.messages(`${读起}-${止}`);
  const filter = createTextFilter(设置.标签);
  const out: 待压缩楼层[] = [];
  for (let i = 0; i < all.length; i++) {
    const m = all[i];
    if (!m || m.role !== 'assistant' || m.is_hidden) continue;
    if (m.message_id < 起 || m.message_id > 止) continue;
    const 正文 = filter(m.message).trim();
    if (!正文) continue;
    let 用户输入 = '';
    for (let j = i - 1; j >= 0; j--) {
      if (all[j]?.role === 'user' && !all[j]?.is_hidden) {
        用户输入 = filter(all[j].message).trim().slice(0, 300);
        break;
      }
      if (all[j]?.role === 'assistant') break;
    }
    out.push({ 楼层: m.message_id, ...(用户输入 ? { 用户输入 } : {}), 正文 });
  }
  return out;
}

/**
 * 按用户设定的「批大小」规划区间补压批次（纯函数）：
 *   - 严格按 `批大小` 分组（不强行 4 层合一，避免长楼层补压失真）；
 *   - `覆盖已有 = false`（默认断点续补）：跳过已被现有 DM 覆盖的楼层；
 *   - `覆盖已有 = true`：区间内所有 AI 楼层均重新分批压缩。
 */
export function 规划区间补压批次(
  ai楼层们: 待压缩楼层[],
  已有记忆: 导演记忆条[] | undefined,
  参数: { 批大小: number; 覆盖已有?: boolean },
): { 待压组: 待压缩楼层[][]; 跳过数: number } {
  const 批大小 = Math.max(1, Math.min(6, Math.round(参数.批大小 || 1)));
  const 排序 = [...ai楼层们]
    .filter(x => String(x?.正文 ?? '').trim().length > 0)
    .sort((a, b) => a.楼层 - b.楼层);
  const 已有 = 已有记忆 ?? [];

  let 跳过数 = 0;
  const 待选: 待压缩楼层[] = [];
  for (const 楼 of 排序) {
    const 已覆盖 =
      !参数.覆盖已有 && 已有.some(条 => 条.起始楼层 <= 楼.楼层 && 楼.楼层 <= 条.结束楼层);
    if (已覆盖) {
      跳过数 += 1;
      continue;
    }
    待选.push(楼);
  }

  const 待压组: 待压缩楼层[][] = [];
  for (let i = 0; i < 待选.length; i += 批大小) {
    待压组.push(待选.slice(i, i + 批大小));
  }
  return { 待压组, 跳过数 };
}

/**
 * 合并手动补压产出的新条目：
 *   - `覆盖冲突 = true` 时移除与新条区间重叠的旧 DM；若旧条起止楼层完全一致则沿用原 `DM` 编码，保护已有伏笔引用不悬空。
 */
export function 合并覆盖区间内置记忆(
  旧列表: 导演记忆条[] | undefined,
  新条: 导演记忆条,
  选项: { 覆盖冲突?: boolean; 最大楼层?: number } = {},
): 导演记忆条[] {
  const 旧 = 旧列表 ?? [];
  if (!选项.覆盖冲突) {
    return 合并内置记忆(旧, [新条], 选项.最大楼层);
  }
  const 精确匹配 = 旧.find(条 => 条.起始楼层 === 新条.起始楼层 && 条.结束楼层 === 新条.结束楼层);
  const 保留旧 = 旧.filter(
    条 => 条.结束楼层 < 新条.起始楼层 || 条.起始楼层 > 新条.结束楼层,
  );
  const 拟入 = 精确匹配 ? { ...新条, 编码: 精确匹配.编码 } : 新条;
  return 合并内置记忆(保留旧, [拟入], 选项.最大楼层);
}

export interface 补压进度 {
  进行中: boolean;
  已完成: number;
  总批数: number;
  成功数: number;
  失败数: number;
  跳过数: number;
  当前范围: string;
  最近编码: string;
  已中止: boolean;
  状态文本: string;
}

export interface 手动补压输入 {
  host: Pick<Host, 'chat'>;
  设置: Settings;
  chatId: string;
  起始楼层: number;
  结束楼层: number;
  覆盖已有?: boolean;
  /** 并发请求数（1~6，默认 1；面板默认传 3，提升长历史补压速度） */
  并发数?: number;
  当前时间文本?: string;
  主角名?: string;
  读当前记忆: () => 导演记忆条[];
  保存记忆: (新全量: 导演记忆条[]) => boolean;
  onProgress?: (进度: 补压进度) => void;
  /** 仅供单测注入假请求 */
  发请求?: (messages: { role: 'system' | 'user'; content: string }[], signal: AbortSignal) => Promise<string>;
}

/**
 * 按用户指定的 [起始楼层, 结束楼层] 逐批手动补压历史记忆：
 *   - 每压完 1 批立即落盘（支持断点续补与随时停止）；
 *   - 连续失败 3 次自动停止，防止错误 Key 空打几十轮；
 *   - 完成后若启用了向量接口，自动后台把本次新增条目向量化存入 IndexedDB。
 */
export async function 手动补压区间内置记忆(输入: 手动补压输入): Promise<补压进度> {
  const 规范聊ID = String(输入.chatId ?? '').trim();
  if (!规范聊ID) {
    const 错: 补压进度 = {
      进行中: false,
      已完成: 0,
      总批数: 0,
      成功数: 0,
      失败数: 0,
      跳过数: 0,
      当前范围: '',
      最近编码: '',
      已中止: false,
      状态文本: '当前聊天尚未保存（chatId 为空），无法补压记忆',
    };
    输入.onProgress?.(错);
    return 错;
  }
  if (手动补压进行中) {
    const 忙: 补压进度 = {
      进行中: true,
      已完成: 0,
      总批数: 0,
      成功数: 0,
      失败数: 0,
      跳过数: 0,
      当前范围: '',
      最近编码: '',
      已中止: false,
      状态文本: '已有补压任务正在进行中',
    };
    return 忙;
  }

  // 启动手动补压前先停掉在途的自动后台压缩，避免并发抢号
  if (异步压缩进行中) 中止内置记忆压缩('启动手动历史补压');

  const ai楼层们 = 收集区间AI楼层(输入.host, 输入.设置, 输入.起始楼层, 输入.结束楼层);
  const { 待压组, 跳过数 } = 规划区间补压批次(ai楼层们, 输入.读当前记忆(), {
    批大小: 输入.设置.导演.记忆压缩批大小,
    覆盖已有: !!输入.覆盖已有,
  });

  const 进度: 补压进度 = {
    进行中: 待压组.length > 0,
    已完成: 0,
    总批数: 待压组.length,
    成功数: 0,
    失败数: 0,
    跳过数,
    当前范围: '',
    最近编码: '',
    已中止: false,
    状态文本:
      待压组.length === 0
        ? 跳过数 > 0
          ? `所选区间内 ${跳过数} 层 AI 回复均已存在记忆（如需重压请勾选「覆盖区间内已有记忆」）`
          : '所选楼层区间内没有可压缩的 AI 回复'
        : `准备补压 ${待压组.length} 批（已跳过 ${跳过数} 层）…`,
  };
  输入.onProgress?.({ ...进度 });
  if (待压组.length === 0) return 进度;

  const controller = new AbortController();
  手动补压控制器 = controller;
  手动补压进行中 = true;
  const 记忆配置 = 解析记忆接口配置(输入.设置);
  const 并发 = Math.max(1, Math.min(6, Math.round(Number(输入.并发数) || 1)));
  const 新增列表: 导演记忆条[] = [];
  let 连败 = 0;
  const 运行 = { 停止原因: '' as '' | '用户' | '环境' | '熔断' };

  // 预先按楼层顺序为每批签发确定性的 DM 编码（并发完成顺序不同也不会抢号或乱序）
  const 预排已有: 导演记忆条[] = [...输入.读当前记忆()];
  const 计划批次们: { 批次: 待压缩批次; 范围文: string; 源指纹: 楼层指纹[] }[] = 待压组.map(组 => {
    const 起 = 组[0].楼层;
    const 止 = 组[组.length - 1].楼层;
    const 精确旧 = 输入.覆盖已有 ? 预排已有.find(条 => 条.起始楼层 === 起 && 条.结束楼层 === 止) : undefined;
    const 编码 = 精确旧 ? 精确旧.编码 : 签发下一个DM编码(预排已有);
    if (!精确旧) {
      预排已有.push({ 编码, 起始楼层: 起, 结束楼层: 止, 时间跨度: '', 概览: '占位', 事实卡: '占位' });
    }
    return {
      批次: { 楼层们: 组, 起始楼层: 起, 结束楼层: 止, 编码 },
      范围文: 止 > 起 ? `#${起}~#${止}` : `#${起}`,
      源指纹: 计算批次指纹(组),
    };
  });

  let 下一个索引 = 0;
  const 并发前缀 = 并发 > 1 ? `并发×${并发} ` : '';

  const 跑工作协程 = async () => {
    while (true) {
      if (controller.signal.aborted) {
        if (!运行.停止原因) 运行.停止原因 = '用户';
        break;
      }
      const idx = 下一个索引;
      if (idx >= 计划批次们.length) break;
      下一个索引 += 1;

      const 此刻聊 = String(输入.host.chat.currentChatId() ?? '').trim();
      if (!此刻聊 || 此刻聊 !== 规范聊ID) {
        运行.停止原因 = '环境';
        controller.abort();
        break;
      }

      const { 批次, 范围文, 源指纹 } = 计划批次们[idx];
      进度.当前范围 = 范围文;
      进度.状态文本 = `${并发前缀}正在补压 ${范围文}（已完成 ${进度.已完成}/${进度.总批数} 批）…`;
      输入.onProgress?.({ ...进度 });

      try {
        const messages = 构造记忆压缩提示词(批次, {
          当前时间文本: 输入.当前时间文本,
          主角名: 输入.主角名,
        });
        const raw = 输入.发请求
          ? await 输入.发请求(messages, controller.signal)
          : await chatCompletion(messages, {
              config: 记忆配置,
              temperature: 记忆配置.温度,
              max_tokens: 记忆配置.最大token,
              signal: controller.signal,
              标签: '剧情导演·历史补压',
            });

        if (controller.signal.aborted) {
          if (!运行.停止原因) 运行.停止原因 = '用户';
          break;
        }
        const 完后聊 = String(输入.host.chat.currentChatId() ?? '').trim();
        const 此刻末层 = 输入.host.chat.lastMessageId();
        if (!完后聊 || 完后聊 !== 规范聊ID || 此刻末层 < 批次.结束楼层 || !核验批次指纹未变(输入.host, 输入.设置, 源指纹)) {
          运行.停止原因 = '环境';
          controller.abort();
          break;
        }

        const 条 = 解析记忆压缩结果(raw, 批次);
        if (!条) {
          连败 += 1;
          进度.失败数 += 1;
          记记忆压缩失败(`补压 ${范围文} 返回非合法 JSON`);
        } else {
          const 最新全量 = 合并覆盖区间内置记忆(输入.读当前记忆(), 条, {
            覆盖冲突: !!输入.覆盖已有,
            最大楼层: 此刻末层,
          });
          const 落盘成功 = 输入.保存记忆(最新全量);
          if (落盘成功) {
            连败 = 0;
            重置记忆失败状态();
            进度.成功数 += 1;
            进度.最近编码 = 条.编码;
            新增列表.push(条);
          } else {
            连败 += 1;
            进度.失败数 += 1;
          }
        }
      } catch (error) {
        if (controller.signal.aborted) {
          if (!运行.停止原因) 运行.停止原因 = '用户';
          break;
        }
        连败 += 1;
        进度.失败数 += 1;
        const 原因 = error instanceof Error ? error.message : String(error);
        记记忆压缩失败(`补压 ${范围文}: ${原因}`);
        console.warn(`[剧情导演·历史补压] ${范围文} 失败:`, 原因);
      }

      进度.已完成 += 1;
      if (连败 >= 记忆失败熔断阈值) {
        运行.停止原因 = '熔断';
        controller.abort();
        break;
      }
      进度.状态文本 = `${并发前缀}正在补压（已完成 ${进度.已完成}/${进度.总批数} 批${进度.最近编码 ? `，最近 ${进度.最近编码}` : ''}）…`;
      输入.onProgress?.({ ...进度 });
    }
  };

  try {
    const 协程数 = Math.min(并发, 计划批次们.length);
    await Promise.all(Array.from({ length: 协程数 }, () => 跑工作协程()));

    if (运行.停止原因 === '熔断') {
      进度.状态文本 = `连续失败 ${连败} 次已自动停止（已保存 ${进度.成功数}/${进度.总批数} 批，请检查记忆接口）`;
    } else if (运行.停止原因 === '环境') {
      进度.已中止 = true;
      进度.状态文本 = `楼层或聊天已变更，停止补压（已保存 ${进度.成功数}/${进度.总批数} 批）`;
    } else if (运行.停止原因 === '用户' || controller.signal.aborted) {
      进度.已中止 = true;
      进度.状态文本 = `已停止补压（已保存 ${进度.成功数}/${进度.总批数} 批）`;
    } else {
      进度.状态文本 =
        进度.失败数 > 0
          ? `补压结束：成功 ${进度.成功数} 批，失败 ${进度.失败数} 批，跳过 ${进度.跳过数} 层`
          : `补压完成：共新增/更新 ${进度.成功数} 条记忆（跳过 ${进度.跳过数} 层）`;
    }
    if (新增列表.length > 0 && 向量接口已启用(输入.设置)) {
      void 后台补算记忆向量(新增列表, 输入.设置.向量接口, { 放宽上限: true });
    }
  } finally {
    if (手动补压控制器 === controller) 手动补压控制器 = null;
    手动补压进行中 = false;
    进度.进行中 = false;
    输入.onProgress?.({ ...进度 });
  }
  return 进度;
}
