import { useHost } from './host';
import { buildInjectionPrompt, build本幕指令 } from './prompts';
import type { Settings, 导演账本 } from './schema';
import { 读离线状态, 读玩家纸条 } from './运行状态';
import { 判定台上, type 台上结论 } from './台上';
import { toastWarning } from './toast';
import { WORLDBOOK_ENTRY_NAME, is导演条目, 有账本事实, 错误文本, 解析事实层落点, 清理别处的副本, 列出疑似旧条目 } from './世界书落点';
import { 串行写世界书 } from '../共用/世界书锁';

export { is导演条目, 有账本事实, 错误文本, 解析事实层落点 } from './世界书落点';
export type { 事实层落点 } from './世界书落点';

const ACU_BLOCKED_KEYWORDS = ['规则', '思维链', 'cot', 'MVU', 'mvu', '变量', '状态', 'Status', 'Rule', 'rule', '检定', '判断', '叙事', '文风', 'InitVar', '格式'];
const sanitizeEntryName = (currentName: string): string => { const n = String(currentName || '').trim(); return ACU_BLOCKED_KEYWORDS.some(k => n.includes(k)) ? WORLDBOOK_ENTRY_NAME : n; };
const 防递归 = { prevent_incoming: true, prevent_outgoing: true, delay_until: null };

let warnedNoWorldbook = false;
let warned疑似旧条目 = false;

export async function sync编剧备忘(data: 导演账本, enabled: boolean, settings: Settings): Promise<void> {
  const 要写 = !!enabled && settings?.启用导演 !== false && 有账本事实(data) && !data?.已剧终;
  try {
    const 解析 = await 解析事实层落点({ 允许新建: 要写 });
    if (解析.悬空) console.warn(`[剧情导演] 角色卡主世界书「${解析.悬空}」不可读(链接悬空/未安装)${解析.落点 ? `, 已回退到「${解析.落点.名}」(${解析.落点.来源})` : ', 且没有可用回退目标'}`);
    if (!解析.落点) {
      if (要写) {
        console.error(`[剧情导演] 编剧备忘未送达: ${解析.失败原因}`);
        if (!warnedNoWorldbook) { warnedNoWorldbook = true; toastWarning(`「编剧备忘」未送达(主 AI 拿不到账本事实): ${解析.失败原因}`, '剧情导演'); }
      }
      return;
    }
    const 名 = 解析.落点.名;
    if (!要写) { await 清理别处的副本(''); warnedNoWorldbook = false; return; }
    const content = buildInjectionPrompt(data, { 平静: !!settings?.导演?.平静模式 || 读玩家纸条().暂缓轮数 > 0 });
    await 串行写世界书(名, async () => {
      const existing = (await useHost().worldbook.entries(名)).find(is导演条目);
      if (existing) {
        const 目标名 = sanitizeEntryName(existing.name || WORLDBOOK_ENTRY_NAME);
        const 防递归齐 = existing.recursion?.prevent_incoming === true && existing.recursion?.prevent_outgoing === true && (existing.recursion?.delay_until ?? null) === null;
        if (existing.name === 目标名 && existing.content === content && existing.enabled === true && 防递归齐 && (!('extra' in existing) || existing.extra?.daoyan === true)) return;
        await useHost().worldbook.update(名, wb => wb.map(e => (is导演条目(e) ? { ...e, name: sanitizeEntryName(e.name || WORLDBOOK_ENTRY_NAME), content, enabled: true, recursion: 防递归, extra: { ...(e.extra ?? {}), daoyan: true } } : e)));
      } else {
        try {
          const 疑似 = (await 列出疑似旧条目()).filter(项 => 项.书 === 名);
          if (疑似.length && !warned疑似旧条目) {
            warned疑似旧条目 = true;
            console.warn(`[剧情导演] 「${名}」里还有 ${疑似.length} 条疑似旧版命名的条目(如 ${疑似[0].条目}) —— 插件不再自动删, 会与新条目同时注入, 建议手动清理`);
          }
        } catch { /* ignore */ }
        await useHost().worldbook.create(名, [{
          name: WORLDBOOK_ENTRY_NAME, content, enabled: true, probability: 100,
          strategy: { type: 'constant', keys: [], keys_secondary: { logic: 'not_any', keys: [] }, scan_depth: 'same_as_global' },
          position: { type: 'after_character_definition', role: 'system', depth: 0, order: 100 },
          recursion: 防递归, extra: { daoyan: true },
        }]);
      }
    });
    await 清理别处的副本(名);
    warnedNoWorldbook = false;
  } catch (error) {
    const 原因 = 错误文本(error);
    console.error(`[剧情导演] 同步编剧备忘到世界书失败: ${原因}`);
    if (要写 && !warnedNoWorldbook) { warnedNoWorldbook = true; toastWarning(`「编剧备忘」未送达: ${原因}`, '剧情导演'); }
  }
}

const 指令注入ID = (() => { try { return `daoyan-act-${useHost().vars.scriptId()}`; } catch { return 'daoyan-act'; } })();
const ACT_INJECTION: InjectionPrompt = { id: 指令注入ID, position: 'in_chat', depth: 0, role: 'system', content: '', should_scan: false };
let lastContent = '', injected = false;
const 在群聊 = (): boolean => { try { return !!useHost().chat.isGroupChat(); } catch { return false; } };
export const 平静前指令作废 = (data: 导演账本 | null | undefined): boolean => (Number(data?.平静场数) || 0) > 0;

export function 此刻台上(data: 导演账本 | null | undefined, settings: Settings, 暂停注入: boolean): 台上结论 {
  const 接管轮数 = Math.max(1, Math.round(Number(settings.导演.接管轮数) || 4)), 已分析 = Number(data?.已分析轮数) || 0;
  const 冷启动未满 = 接管轮数 > 1 && 已分析 > 0 && 已分析 < 接管轮数 && !data?.当前指令;
  return 判定台上({
    启用导演: !!settings.启用导演, 已剧终: !!data?.已剧终, 群聊: 在群聊(), 自动接管: !!settings.导演.自动接管,
    暂停注入, 待决死亡: !!data?.待决死亡, 平静模式: !!settings.导演.平静模式 || 读玩家纸条().暂缓轮数 > 0,
    引擎暂停: !!读离线状态().自动暂停, 有指令: !!data?.当前指令,
    有契约: !冷启动未满 && (!!(data?.章回?.契约 && (data.章回.契约.义务 ?? []).length) || (!!data?.收官请求 && !!data?.当前指令)),
    指令已跳过: !!data?.当前指令?.已跳过, 平静前作废: 平静前指令作废(data), 平静场数: Number(data?.平静场数) || 0,
  });
}

function 红线块(settings: Settings, 原因: string): string {
  const 红线 = (settings.导演.红线 ?? []).map(x => String(x ?? '').trim()).filter(Boolean);
  return 红线.length ? ['[剧情导演 · 红线]', `以下是用户钉死的红线，**优先于一切**（${原因}，只有这些约束仍然有效）：`, ...红线.map(项 => `- ${项}`)].join('\n') : '';
}

export function 台上文本(data: 导演账本 | null | undefined, settings: Settings, 暂停注入: boolean): { 结论: 台上结论; 文本: string } {
  const 结论 = 此刻台上(data, settings, 暂停注入);
  return { 结论, 文本: 结论.种类 === '只红线' ? 红线块(settings, 结论.短原因) : 结论.种类 === '下令' && data ? build本幕指令(data, settings) : '' };
}

export const 应注入的指令文本 = (data: 导演账本 | null | undefined, settings: Settings, 暂停注入: boolean): string => 台上文本(data, settings, 暂停注入).文本;
const 撤指令 = (): void => { injected = false; try { useHost().inject.uninject([指令注入ID]); } catch { /* ignore */ } };
const 注指令 = (content: string, 失败文案: string): void => {
  ACT_INJECTION.content = content;
  try { useHost().inject.inject([ACT_INJECTION]); injected = true; } catch (error) { console.warn(`[剧情导演] ${失败文案}:`, error); }
};

export function sync本幕指令(data: 导演账本 | null | undefined, settings: Settings, 暂停注入: boolean, 临时校准?: string): void {
  if (settings?.启用导演 === false) { remove本幕指令(); return; }
  const 基础 = 应注入的指令文本(data, settings, 暂停注入), 校 = String(临时校准 ?? '').trim();
  const content = 基础 && 校 && 此刻台上(data, settings, 暂停注入).种类 === '下令' ? `${基础}\n【本轮即时校准】${校}` : 基础;
  const active = content.length > 0;
  if (content === lastContent) {
    if (!active && injected) 撤指令();
    else if (active && !injected) 注指令(content, '补注入本幕指令失败');
    return;
  }
  lastContent = content;
  if (injected) 撤指令();
  if (active) 注指令(content, '注入本幕指令失败');
}

export const remove本幕指令 = (): void => { lastContent = ''; 撤指令(); };
export const renew本幕指令 = (data: 导演账本 | null | undefined, settings: Settings, 暂停注入: boolean): void => { 撤指令(); lastContent = ''; sync本幕指令(data, settings, 暂停注入); };
