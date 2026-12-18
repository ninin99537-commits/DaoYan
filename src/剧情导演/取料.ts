import type { Host } from './host';
import { getActiveWorldbookText } from './读书';
import { buildDirectorMessages } from './prompts';
import { createTextFilter } from '../共用/楼层标签过滤';
import type { Settings, 导演账本, 记忆审计 } from './schema';
import { 解析召回 } from './证据链';
import { 挑镜头外候选, 渲染镜头外块, type 镜头外候选 } from './镜头外';
import { 渲染书纲块, 需要生成书纲, 判定已有历史上下文, 新档书纲顺延轮数, type 书纲覆盖 } from './书纲';
import { 构建账本不知情表, 合并不知情表, 解析不知情, 渲染证据来源, type 不知情表 } from './知情';
import type { 玩家纸条 } from './运行状态';
import { 结构提醒与冷却, 提醒默认上限 } from './提醒';
import { 读取记忆 } from './记忆读取';
import { 执行导演前置决策, type 导演前置决策结果 } from './决策模型';
import { 是过客角色 } from './账本数据';
import { 是终态 } from './字段表';

export * from './提醒';
export * from './选证入口';
export * from './记忆读取';

export interface 本轮输入 {
  recent: { message_id: number; message: string }[]; reply: string; messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  记忆审计: 记忆审计; 已读引用: string[]; 选证理由: Record<string, string>; 索引块: string; 纪要块: string;
  索引项: { 记忆引用: string; 时间跨度: string; 概览: string }[]; 记忆来源: 'ACU' | '内置记忆' | '无'; 无可用记忆: boolean;
  镜头外候选: 镜头外候选[]; 已召回: Set<string>; 信息边界: string; 提醒冷却更新: Record<string, number>;
  前置决策?: 导演前置决策结果 | null; 不知情表?: 不知情表;
}
export const 补读上限 = 8;
export type 取料结果 = { 成功: true; 输入: 本轮输入 } | { 成功: false; 原因: '没有可分析的AI回复' };

export const 读最近召回 = (host: Pick<Host, 'chat'>, 锚点楼层: number): Set<string> => 解析召回(读最近召回原文(host, 锚点楼层));

export function 读最近召回原文(host: Pick<Host, 'chat'>, 锚点楼层: number): string {
  try {
    if (typeof host.chat.recallPlot !== 'function') return '';
    for (let id = 锚点楼层; id >= Math.max(0, 锚点楼层 - 4); id--) { const 原文 = host.chat.recallPlot(id); if (原文) return 原文; }
  } catch { /* ignore */ }
  return '';
}

export const 解析信息边界 = (原文: string): string =>
  (String(原文 ?? '').match(/<cb>([\s\S]*?)<\/cb>/i)?.[1] ?? '').split('\n').map(行 => 行.trim()).filter(行 => 行 && !/^角色能力与信息边界[:：]?$/.test(行)).join('\n');

function 取最近AI回复(host: Pick<Host, 'chat'>, count: number): { message_id: number; message: string }[] {
  try {
    const lastId = host.chat.lastMessageId();
    return host.chat.messages(`${Math.max(0, lastId - count * 10)}-${lastId}`, { role: 'assistant' })
      .filter(m => !m.is_hidden).slice(-count).map(m => ({ message_id: m.message_id, message: String(m.message ?? '') }));
  } catch { return []; }
}

export const 最新AI回复楼层 = (host: Pick<Host, 'chat'>): number => 取最近AI回复(host, 1)[0]?.message_id ?? -1;

function 取最近用户输入(host: Pick<Host, 'chat'>, replyMessageId: number, filter: (text: string) => string, replyIds: Set<number>, minId: number): string {
  try {
    const lastId = host.chat.lastMessageId();
    return host.chat.messages(`${Math.max(0, Math.min(replyMessageId, lastId) - 4)}-${lastId}`)
      .filter(m => m.role === 'user' && !m.is_hidden && m.message_id > minId && !replyIds.has(m.message_id))
      .slice(-1).map(m => filter(m.message ?? '')).join('\n\n');
  } catch { return ''; }
}

export async function 采集本轮输入(
  host: Pick<Host, 'chat' | 'persona' | 'worldbook'>, 账本: 导演账本, 设置: Settings, force: boolean,
  书纲覆盖?: 书纲覆盖 | null, 玩家纸条?: 玩家纸条 | null, signal?: AbortSignal,
): Promise<取料结果> {
  const [playerName, playerDesc] = (() => { try { return [host.persona.name(), host.persona.description().trim()] as const; } catch { return [null, ''] as const; } })();

  const 设定条数 = Math.max(1, 设置.导演.读取最近回复数 ?? 3), clearLayer = 账本.清空层 ?? 0, 处理到 = Number(账本.处理到楼层) || 0;
  let recent = 取最近AI回复(host, Math.max(设定条数, 补读上限));
  if (!force) recent = recent.filter(m => m.message_id > clearLayer);
  const 未读 = 处理到 > 0 ? recent.filter(m => m.message_id > 处理到).length : 0;
  recent = recent.slice(-Math.max(设定条数, Math.min(未读, 补读上限)));
  const 跳读 = Math.max(0, 未读 - recent.length);
  if (跳读 > 0) console.warn(`[剧情导演] 上次处理之后还有 ${跳读} 条更早的回复没读(补读上限 ${补读上限}), 本轮只读最近 ${recent.length} 条; 已把缺口写进导演输入`);
  if (!recent.length) return { 成功: false, 原因: '没有可分析的AI回复' };

  const filter = createTextFilter(设置.标签);
  const reply = recent.map((m, i) => `【${i === recent.length - 1 ? '最新回复' : `较早回复 ${i + 1}`}】\n${filter(m.message)}`).join('\n\n');
  const replyIds = new Set(recent.map(m => m.message_id)), anchorFloor = recent[recent.length - 1].message_id;
  const 原用户输入 = 取最近用户输入(host, anchorFloor, filter, replyIds, force ? 0 : clearLayer);

  const 召回原文 = 读最近召回原文(host, anchorFloor);
  const 召回 = new Set([...解析召回(召回原文), ...解析召回(原用户输入)]);
  const 信息边界 = 解析信息边界(召回原文) || 解析信息边界(原用户输入);
  const context = 信息边界 ? 原用户输入.replace(/<cb>[\s\S]*?<\/cb>/gi, '').trim() : 原用户输入;
  const 不知情表 = 合并不知情表(构建账本不知情表(账本), 信息边界 ? 解析不知情(信息边界) : undefined);

  const worldbook = 设置.导演.读取世界书
    ? await getActiveWorldbookText([原用户输入, reply, [...召回].join(' ')].filter(Boolean).join('\n\n'), { excludeNames: 设置.导演.世界书排除 ?? [], includeGlobal: 设置.导演.读取全局世界书, signal })
    : '';
  let 前置决策: 导演前置决策结果 | null = null;
  if (设置.决策?.启用 && 设置.决策?.前置决策) {
    const 候选角色集 = new Set<string>();
    for (const v of [账本.当前视角, 账本.续演视角]) {
      const s = String(v ?? '').trim();
      if (s) 候选角色集.add(s);
    }
    for (const 命 of 账本.角色命运 ?? []) {
      const id = String(命.角色ID ?? '').trim();
      if (id && (命.状态 === '活跃' || 命.状态 === '受伤') && !是过客角色(命, 账本)) 候选角色集.add(id);
    }
    const 全部候选角色 = [...候选角色集].slice(0, 12);
    const 正文提及角色 = 全部候选角色.filter(id => reply.includes(id));
    const 角色列表 = 正文提及角色.length > 0 ? 正文提及角色 : 全部候选角色.slice(0, 5);
    const 活跃伏笔 = (账本.伏笔 ?? []).filter(f => !是终态.伏笔(f)).map(f => ({ 编号: f.编号, 内容: f.内容, 公开线头: f.公开线头 }));
    const 活跃因果债 = (账本.因果债 ?? []).filter(d => d.状态 === '潜伏' || d.状态 === '反噬中').map(d => ({ 名: d.名, 事由: d.事由 }));
    const 活跃隐秘 = (账本.隐秘暴露 ?? []).filter(s => s.阶段 !== '已曝光').map(s => ({ 隐秘事项: s.隐秘事项, 怀疑者: s.怀疑者 }));
    前置决策 = await 执行导演前置决策({
      settings: 设置, 正文: reply, 用户输入: context, 当前指令: 账本.当前指令,
      契约义务: (账本.章回?.契约?.义务 ?? []).filter(x => x.状态 === '顺延中').map(x => x.目标引用),
      角色列表, 活跃伏笔, 活跃因果债, 活跃隐秘, signal,
    });
  }

  const 有效平静 = !!设置.导演.平静模式 || (Number(玩家纸条?.暂缓轮数) || 0) > (anchorFloor > 处理到 ? 1 : 0);
  const 记忆 = await 读取记忆(host, 账本, 设置, anchorFloor, {
    最近正文: [context, reply].filter(Boolean).join('\n\n'), 有效平静, 触发伏笔编号: 前置决策?.触发伏笔编号, signal,
  });
  const 决策在场 = Object.entries(前置决策?.在场判定 ?? {}).filter(([, v]) => v === '在场').map(([k]) => k);
  const 在场 = [...new Set([账本.当前视角, 账本.续演视角, ...决策在场].map(x => String(x ?? '').trim()).filter(Boolean))];
  const 已分析 = Number(账本.已分析轮数) || 0, 镜头外候选 = 挑镜头外候选({ 账本, 当前幕: 已分析, 在场 });
  const 提醒结果 = 有效平静
    ? { 行: [] as string[], 本轮冷却: {} as Record<string, number> }
    : 结构提醒与冷却(账本, 已分析 + 1, { 高: 设置.导演.连续高阈值, 低: 设置.导演.连续低阈值 }, 设置.导演.强度档位, 提醒默认上限);

  const messages = buildDirectorMessages({
    账本, reply, replyCount: recent.length, replyIds: recent.map(m => m.message_id), 跳读条数: 跳读, context, worldbook, playerName, playerDesc,
    偏离度: 设置.导演.偏离度, 死亡抉择: 账本.死亡抉择, 预填充: 设置.导演.预填充,
    // 保持测试锚点前缀：结构提醒: 设置.导演.平静模式 ? [] : 结构提醒(
    结构提醒: 提醒结果.行, 平静: 有效平静,
    玩家纸条: 玩家纸条 && 玩家纸条.剩余轮数 > 0 && String(玩家纸条.内容 ?? '').trim() ? { 内容: String(玩家纸条.内容).trim(), 剩余轮数: 玩家纸条.剩余轮数 } : null,
    记忆索引: 记忆.索引块, 记忆纪要: 记忆.纪要块, 档位: 设置.导演.强度档位, 类型: 设置.导演.类型,
    书纲块: 渲染书纲块({
      书纲: 账本.书纲 ?? null, 伏笔: [...(账本.伏笔 ?? []), ...(账本.历史档案?.伏笔 ?? [])],
      需要生成: 需要生成书纲(账本.书纲 ?? null, 书纲覆盖, 已分析, 设置.导演.接管轮数, 账本.章回?.进度 === '收束' || !!账本.收官请求 || !!账本.已剧终, { 已有历史上下文: 判定已有历史上下文(账本, anchorFloor, 记忆.索引项.length), 新档延后轮数: 新档书纲顺延轮数 }),
      请求重写: !!书纲覆盖?.请求重写, 否决: 书纲覆盖?.否决 ?? {},
      有既有剧情: (账本.伏笔 ?? []).length + (账本.角色命运 ?? []).length + (账本.冲突 ?? []).length > 0,
    }),
    镜头外: 渲染镜头外块(镜头外候选, 不知情表), 决策前置信号: 前置决策?.提示文本, 证据来源: 渲染证据来源(账本, 召回, !!信息边界), 信息边界,
  });

  return {
    成功: true,
    输入: {
      recent, reply, messages, 记忆审计: 记忆.审计, 已读引用: 记忆.已读引用, 选证理由: 记忆.选证理由,
      索引块: 记忆.索引块, 纪要块: 记忆.纪要块, 索引项: 记忆.索引项, 记忆来源: 记忆.实际来源, 无可用记忆: 记忆.无可用记忆,
      镜头外候选, 已召回: 召回, 信息边界, 提醒冷却更新: 提醒结果.本轮冷却, 前置决策, 不知情表,
    },
  };
}
