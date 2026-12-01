// 剧情导演 · 内置编剧记忆（P8p，2026-12-02）
// ---------------------------------------------------------------------------
// 为什么要有它：
//   1. 不用 ACU 的用户在没有外部记忆插件时，既需要长线事实记忆，也需要避免「缺 AM 编码导致证据守卫卡死」；
//   2. 给导演看的记忆与给主 AI 看的纪要天然不同：不需要 800 字环境描写与大段台词复述，
//      只需要 50 字索引行 + 120~200 字编剧专用事实卡（人物行动、承诺/债务、筹码/隐秘、破绽、硬数字、谁不在场）。
//
// 四条设计纪律：
//   ① **只给导演看，绝不写进主 AI 世界书**（不污染主 AI 上下文与世界观）；
//   ② **随楼层快照落盘**（删楼/重 roll 自动回滚，绝不残留未来记忆造成剧透）；
//   ③ **出窗异步压缩**（导演每轮本就直读最近 N 层正文，只在旧楼层滚出直读窗口且攒够批大小时后台调用记忆 AI，零串行延迟）；
//   ④ **编码 `DM0001` 无缝复用两级记忆通道**（`记忆检索器` 同接口，选证/证据链/待读队列/回收门槛零改造复用）。
import json5 from 'json5';
import { 去信封 } from '../共用/去信封';
import { createTextFilter } from '../共用/楼层标签过滤';
import { chatCompletion } from './api';
import type { Host } from './host';
import type { ApiConfig, Settings, 导演记忆条 } from './schema';
import {
  归一引用,
  type 记忆检索器,
  type 索引项,
  type 详细纪要,
  type 缺失引用,
  type 检索诊断,
} from './记忆检索';

/** 内置记忆保留上限（与 ACU 蓝灯索引上限对齐） */
export const 内置记忆上限 = 250;
/** 单次后台压缩最多合并几条滚出窗口的 AI 回复（避免中途开启时一次灌几十楼爆上下文） */
export const 单次压缩最大条数 = 4;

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
    直连: 记.直连 ?? true,
    温度: 记.温度 ?? 0.2,
    对账温度: 记.温度 ?? 0.2,
    最大token: 记.最大token ?? 4096,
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
 *   - 若给出 `最大楼层`，丢弃 `结束楼层 > 最大楼层` 的未来条目（删楼回滚护栏）；
 *   - 按 `起始楼层..结束楼层` 与 `编码` 去重，编码冲突时自动顺延新号；
 *   - 按 `结束楼层` 升序排列，超上限时保留最新 250 条。
 */
export function 合并内置记忆(
  旧列表: 导演记忆条[] | undefined,
  新条们: 导演记忆条[] | undefined,
  最大楼层?: number,
): 导演记忆条[] {
  const 限制 = typeof 最大楼层 === 'number' && Number.isFinite(最大楼层) && 最大楼层 > 0 ? 最大楼层 : 0;
  const 结果: 导演记忆条[] = [];
  const 范围集 = new Set<string>();
  const 编码集 = new Set<string>();

  const 纳入 = (源: 导演记忆条 | undefined, 允许重编号: boolean) => {
    if (!源 || typeof 源 !== 'object') return;
    const 起 = Math.max(0, Number(源.起始楼层) || 0);
    const 止 = Math.max(起, Number(源.结束楼层) || 0);
    if (限制 > 0 && 止 > 限制) return;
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
  return 结果.length > 内置记忆上限 ? 结果.slice(-内置记忆上限) : 结果;
}

/**
 * 把 `导演账本.内置记忆` 包装成与 ACU 同接口的 `记忆检索器`（两级：索引概览 + 按 DM 编号调档事实卡）。
 */
export function 建内置记忆检索器(记忆们: 导演记忆条[] = []): 记忆检索器 {
  const 规范列表 = 合并内置记忆(记忆们, []);
  const 按编码 = new Map<string, 导演记忆条>(规范列表.map(条 => [归一引用(条.编码), 条]));

  const 构诊断 = (): 检索诊断 => ({
    扫描书: ['导演内置记忆'],
    索引来源: 规范列表.length > 0 ? ['导演内置记忆'] : [],
    索引原文长度: 规范列表.reduce((总, 条) => 总 + 条.概览.length + 条.时间跨度.length + 条.编码.length + 12, 0),
    索引条数: 规范列表.length,
    看过条目数: 规范列表.length,
    歧义引用: [],
    无关键词条目: [],
    读取失败: [],
  });

  return {
    async 读当前索引() {
      const 索引: 索引项[] = 规范列表.map(条 => ({
        记忆引用: 条.编码,
        时间跨度: 条.时间跨度 || `第${条.起始楼层}~${条.结束楼层}楼`,
        概览: 条.概览,
      }));
      return { 索引, 诊断: 构诊断() };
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
      return { 已找到, 缺失, 重复, 诊断: 构诊断() };
    },
  };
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

  const 已覆盖最大 = (已有记忆 ?? []).reduce((最大, 条) => Math.max(最大, Number(条.结束楼层) || 0), 0);
  const 滚出窗口 = 有效楼层.slice(0, 有效楼层.length - 窗口).filter(x => x.楼层 > 已覆盖最大);
  if (滚出窗口.length < 批大小) return null;

  const 单批上限 = Math.max(批大小, 单次压缩最大条数);
  const 选中 = 滚出窗口.slice(0, 单批上限);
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
  "概览": "45~75字一句高密度概览：谁在何处做了什么关键事、得到什么结果或留下什么悬念",
  "事实卡": "120~240字编剧专用硬事实：重点保留①关键行动与结果；②立下的承诺/债务/交易/死线；③暴露的破绽/秘密/隐瞒；④具体数字、物件、人名、官职或原话关键句；⑤明确指出哪些相关角色当时不在场或不知情",
  "涉及角色": ["角色1", "角色2"]
}`;

  const user = `${上下文.主角名 ? `主角：${上下文.主角名}\n` : ''}${上下文.当前时间文本 ? `参考故事时间：${上下文.当前时间文本}\n` : ''}待归档楼层范围：第 #${批次.起始楼层} 楼 ~ 第 #${批次.结束楼层} 楼（归档编号 ${批次.编码}）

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

  // 逐个尝试提取最外层 {...}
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
// 后台异步压缩协调器（零串行延迟、并发防重入、删楼/切聊自动丢弃过期结果）
// ---------------------------------------------------------------------------

let 异步压缩进行中 = false;
const 待合并记忆池 = new Map<string, 导演记忆条[]>();

/** 当前是否有后台记忆压缩任务正在执行（供 UI/日志诊断用） */
export function 记忆压缩中(): boolean {
  return 异步压缩进行中;
}

/** 取出并清空某聊天里已压缩完成、等待合并进账本的记忆条（自动滤掉超楼层的过期条） */
export function 消费待合并内置记忆(chatId: string, 最大楼层?: number): 导演记忆条[] {
  const 键 = String(chatId || '__default__');
  const 列 = 待合并记忆池.get(键);
  if (!列 || 列.length === 0) return [];
  待合并记忆池.delete(键);
  if (typeof 最大楼层 === 'number' && Number.isFinite(最大楼层) && 最大楼层 > 0) {
    return 列.filter(x => x.结束楼层 <= 最大楼层);
  }
  return 列;
}

/** 清空某聊天（或全部）的待合并记忆缓冲（清空账本/切聊时调） */
export function 清空待合并内置记忆(chatId?: string): void {
  if (chatId) 待合并记忆池.delete(String(chatId));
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
  /** 不在推进中且未切聊/未删楼时，把新记忆安全落盘并同步到界面 store */
  安全落盘: (新条: 导演记忆条) => void;
}

/**
 * 触发一次后台异步内置记忆压缩（fire-and-forget，不阻塞主导演轮次）。
 * 返回 Promise 仅用于测试或诊断，生产调用方无需 await。
 */
export async function 触发异步内置记忆压缩(输入: 异步压缩输入): Promise<导演记忆条 | null> {
  if (异步压缩进行中) return null;
  const { host, 设置, chatId, 锚点楼层, 清空层 } = 输入;
  const ai楼层们 = 收集可压缩AI楼层(host, 设置, 锚点楼层, 清空层);
  const 批次 = 计算待压缩批次(ai楼层们, 输入.已有记忆, {
    直读窗口数: 设置.导演.读取最近回复数,
    批大小: 设置.导演.记忆压缩批大小,
    清空层,
  });
  if (!批次) return null;

  const 记忆配置 = 解析记忆接口配置(设置);
  const messages = 构造记忆压缩提示词(批次, {
    当前时间文本: 输入.当前时间文本,
    主角名: 输入.主角名,
  });

  异步压缩进行中 = true;
  console.info(
    `[剧情导演·内置记忆] 后台异步压缩 #${批次.起始楼层}~#${批次.结束楼层} → ${批次.编码}（模型=${记忆配置.模型 || '未选'}）`,
  );
  try {
    const raw = await chatCompletion(messages, {
      config: 记忆配置,
      temperature: 记忆配置.温度,
      max_tokens: 记忆配置.最大token,
      标签: '剧情导演·内置记忆',
    });
    const 条 = 解析记忆压缩结果(raw, 批次);
    if (!条) {
      console.warn(`[剧情导演·内置记忆] 压缩返回无法解析为 JSON，本批跳过（下轮自动重试）`);
      return null;
    }

    // 切聊 / 删楼回滚防护：压缩期间若用户已切换聊天或删掉了该楼层，直接丢弃，绝不写进新聊或剧透未来
    const 此刻聊 = host.chat.currentChatId() ?? '';
    if (chatId && 此刻聊 && 此刻聊 !== chatId) {
      console.info('[剧情导演·内置记忆] 压缩完成时已切换聊天，丢弃过期结果');
      return null;
    }
    const 此刻末层 = host.chat.lastMessageId();
    if (此刻末层 >= 0 && 条.结束楼层 > 此刻末层) {
      console.info(`[剧情导演·内置记忆] 楼层 #${条.结束楼层} 已被删除（当前末层 #${此刻末层}），丢弃过期记忆`);
      return null;
    }

    const 键 = String(chatId || '__default__');
    if (输入.正在推进()) {
      // 下一轮导演已经在跑了 → 放进待合并池，由下一轮落盘前安全合并，绝不抢写
      const 池 = 待合并记忆池.get(键) ?? [];
      池.push(条);
      待合并记忆池.set(键, 池);
      console.info(`[剧情导演·内置记忆] ${条.编码} 已暂存待合并池（将在当前推进落盘时并入）`);
    } else {
      输入.安全落盘(条);
      console.info(`[剧情导演·内置记忆] 已归档 ${条.编码}（#${条.起始楼层}~#${条.结束楼层}，${条.事实卡.length} 字）`);
    }
    return 条;
  } catch (error) {
    // 后台记忆压缩失败绝不能影响导演主流程，记一行 warn，下轮自然重试
    console.warn(
      `[剧情导演·内置记忆] 后台压缩失败（不影响导演主流程，下轮自动重试）:`,
      error instanceof Error ? error.message : String(error),
    );
    return null;
  } finally {
    异步压缩进行中 = false;
  }
}
