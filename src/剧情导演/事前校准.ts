import type { 导演账本, Settings } from './schema';
import type { HostPreSend } from './host';
import { chatCompletion } from './api';
import { 精选有效势位 } from './prompts';
import { 执行事前校准门控 } from './决策模型';

export interface 事前校准准入参数 { settings: Settings; 有效平静: boolean; 暂停注入: boolean; 基础指令: string; 用户输入: string; type: unknown; options: any; dryRun: unknown; }
export type 事前校准结果 = { 状态: '已校准'; 校准文本: string; 耗时毫秒: number } | { 状态: '放行'; 校准文本: ''; 耗时毫秒: number } | { 状态: '用户中止'; 校准文本: ''; 原因?: string } | { 状态: '跳过'; 校准文本: ''; 原因: string };
export interface 执行事前校准参数 { 账本: 导演账本; settings: Settings; 基础指令: string; 有效平静: boolean; 暂停注入: boolean; type: unknown; options: any; dryRun: unknown; preSend?: HostPreSend; 调用?: typeof chatCompletion; 门控调用?: typeof 执行事前校准门控; }

const 跳过生成类型 = new Set(['quiet', 'impersonate', 'continue', 'swipe', 'regenerate']);
const 规串 = (v: unknown) => String(v ?? '').trim();

export const 清洗事前用户输入 = (raw: string): string =>
  String(raw ?? '').replace(/<(?:qrf_plot|plot_guidance|recall|cb|summary_recall)\b[^>]*>[\s\S]*?<\/(?:qrf_plot|plot_guidance|recall|cb|summary_recall)>/gi, '').replace(/\r\n?/g, '\n').trim();

export function 应执行事前校准(参数: 事前校准准入参数): { 允许: boolean; 原因?: string } {
  const t = 规串(参数.type).toLowerCase();
  const 拒 =
    !参数.settings.启用导演 || !参数.settings.导演.事前校准 ? '未开启'
    : 参数.有效平静 || 参数.暂停注入 ? '平静或暂停'
    : 参数.dryRun ? 'dryRun'
    : t && 跳过生成类型.has(t) ? `生成类型=${t}`
    : 参数.options?.quiet_prompt || 参数.options?.automatic_trigger ? '后台或自动触发'
    : 参数.options?.signal?.aborted ? '外部信号已中止'
    : !规串(参数.基础指令) ? '无基础指令'
    : 清洗事前用户输入(参数.用户输入).length < 2 ? '用户输入过短'
    : '';
  return 拒 ? { 允许: false, 原因: 拒 } : { 允许: true };
}

export function build事前校准消息(账本: 导演账本, 基础指令: string, 用户输入: string): { role: 'system' | 'user'; content: string }[] {
  const 题材 = 规串(账本.书纲?.题材基调), 清洗输入 = 清洗事前用户输入(用户输入);
  const 势位文本 = 精选有效势位(账本.势位与威望, 4)
    .map(x => `- ${x.名}（${x.层级 || '势位'}｜${x.状态}｜威慑：${x.威慑对象 || '低层级势力'}${x.新层级敞口 ? `｜新敞口：${x.新层级敞口}` : ''}）`).join('\n');
  const system =
    '你是剧情导演的「事前轻量校准器」。你只读原本准备注入主 AI 的本幕指令与玩家刚刚发出的这一句输入，判断是否存在「滞后一拍」的冲突或局势突变。\n' +
    '判断标准：\n1. 玩家只是正常顺着当前场景推进、对话或小幅行动 → 直接输出 PASS。\n' +
    '2. 只有当玩家刚刚这一句**显著改变了局势**（例如：直接亮出高层靠山/关键底牌、强行转场到新地点、当场化解或跳过原冲突、或与原知情边界/势位层级明显撞车）时，才输出 1~2 句极简中文校准指令（总长 ≤ 120 字），告诉主 AI 本轮如何顺应玩家这一手并守住世界观与势位逻辑。\n' +
    '硬规则：严禁剧透未公开真相；严禁推翻红线；严禁输出 JSON、Markdown、解释说明或多余前缀；无需微调时只输出 PASS 四个字母。';
  const user = [
    题材 ? `【当前题材基调】${题材}` : '',
    `【原定本幕指令（depth 0）】\n${基础指令.trim()}`,
    势位文本 ? `【主角已立势位】\n${势位文本}` : '',
    `【玩家刚刚发出的输入】\n${清洗输入.length > 1200 ? `${清洗输入.slice(0, 1200)}…` : 清洗输入}`,
    '请判断：无需微调输出 PASS；确需微调则直接输出 1~2 句简短校准指令。',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

export function 解析事前校准输出(原文: string): string {
  const 净 = String(原文 ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```[\s\S]*?```/g, '').trim()
    .replace(/^(?:(?:【(?:本轮即时校准|即时校准|事前校准|校准|微调)】\s*[:：]?|(?:本轮即时校准|即时校准|事前校准|本轮校准|校准指令|校准|微调)\s*[:：])\s*)+/, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!净 || /^PASS\b/i.test(净) || /^(无需校准|无需微调|无需调整|无冲突|保持原指令|直接放行|放行)[。！!.]*$/.test(净)) return '';
  return 净.length > 220 ? `${净.slice(0, 220)}…` : 净;
}

export function 解析事前校准接口配置(settings: Settings) {
  const 主 = settings.接口, 记 = settings.记忆接口;
  const 用独立 = Boolean(记?.独立配置 && (规串(记.地址) || 规串(记.模型)));
  return {
    地址: (用独立 && 规串(记?.地址)) || 主.地址, 密钥: (用独立 && 规串(记?.密钥)) || 主.密钥, 模型: (用独立 && 规串(记?.模型)) || 主.模型,
    直连: 用独立 && 记?.直连跟随主接口 === false ? (记.直连 ?? true) : !!主.直连, 流式: false, 温度: 0.2,
    最大token: 用独立 && Number(记?.最大token) > 0 ? Number(记?.最大token) : 主.最大token,
  };
}

let 取消在途校准: ((原因: string) => void) | null = null;
export const 中止事前校准 = (原因 = '已取消'): void => { 取消在途校准?.(原因); };

export async function 执行事前校准(参数: 执行事前校准参数): Promise<事前校准结果> {
  const { preSend } = 参数;
  if (preSend?.wasStoppedDuringCurrentSend()) { preSend.markSendAborted(参数.options); return { 状态: '用户中止', 校准文本: '', 原因: '前置阶段已被用户中止' }; }
  const 用户输入 = preSend ? preSend.readPendingUserInput(参数.options) : String(参数.options?.prompt ?? '');
  const 准入 = 应执行事前校准({ ...参数, 用户输入 });
  if (!准入.允许) return { 状态: '跳过', 校准文本: '', 原因: 准入.原因 ?? '不满足条件' };

  const controller = new AbortController();
  let 用户主动中止 = false, 超时 = false, 外部取消原因 = '';
  const 外部信号: AbortSignal | undefined = 参数.options?.signal;
  const onExternalAbort = () => { if (!外部取消原因) { 用户主动中止 = true; controller.abort(); } };
  if (外部信号) {
    if (外部信号.aborted) { preSend?.markSendAborted(参数.options); return { 状态: '用户中止', 校准文本: '' }; }
    外部信号.addEventListener('abort', onExternalAbort, { once: true });
  }
  const restoreUi = preSend ? preSend.beginStopButtonUi(() => { if (!超时 && !外部取消原因) { 用户主动中止 = true; controller.abort(); } }) : () => {};
  const 本次取消 = (原因: string) => { if (!外部取消原因) { 外部取消原因 = 规串(原因) || '已取消'; restoreUi(); controller.abort(); } };
  取消在途校准 = 本次取消;

  const 超时毫秒 = Math.max(2000, Number(参数.settings.导演.事前校准超时毫秒) || 8000);
  const timer = setTimeout(() => { 超时 = true; restoreUi(); controller.abort(); }, 超时毫秒);
  const 开始 = Date.now();
  const 查中断 = (打印中止 = false): 事前校准结果 | null => {
    if (外部取消原因) { console.info(`[剧情导演·事前校准] 已外部取消（${外部取消原因}）`); return { 状态: '跳过', 校准文本: '', 原因: 外部取消原因 }; }
    if (用户主动中止) { preSend?.markSendAborted(参数.options); if (打印中止) console.info('[剧情导演·事前校准] 用户已点击中止，取消本次发送'); return { 状态: '用户中止', 校准文本: '' }; }
    return null;
  };
  try {
    if (参数.settings.决策?.启用 && 参数.settings.决策?.事前校准门控) {
      const 势位摘要 = 精选有效势位(参数.账本.势位与威望, 4)
        .map(x => `${x.名}（${x.层级 || '势位'}｜${x.状态}｜威慑：${x.威慑对象 || '低层级势力'}${x.新层级敞口 ? `｜新敞口：${x.新层级敞口}` : ''}）`)
        .join('；');
      const 门控控制 = new AbortController(), 联动中止 = () => 门控控制.abort();
      controller.signal.addEventListener('abort', 联动中止, { once: true });
      const 门控计时 = setTimeout(() => 门控控制.abort(), Math.max(1500, Math.min(3500, Math.floor(超时毫秒 * 0.45))));
      let 门控: Awaited<ReturnType<typeof 执行事前校准门控>> = null;
      try {
        门控 = await (参数.门控调用 ?? 执行事前校准门控)({ settings: 参数.settings, 基础指令: 参数.基础指令, 用户输入: 清洗事前用户输入(用户输入), 势位摘要, signal: 门控控制.signal });
      } catch (e) { if (controller.signal.aborted) throw e; } finally { clearTimeout(门控计时); controller.signal.removeEventListener('abort', 联动中止); }
      const 门控中断 = 查中断();
      if (门控中断) return 门控中断;
      if (门控?.可直接放行 === true) {
        const 耗时毫秒 = Date.now() - 开始;
        console.info(`[剧情导演·事前校准] 决策门控秒放行（${耗时毫秒}ms${门控.使用密钥掩码 ? `，Key=${门控.使用密钥掩码}` : ''}，跳过生成式校准）`);
        return { 状态: '放行', 校准文本: '', 耗时毫秒 };
      }
    }
    const config = 解析事前校准接口配置(参数.settings);
    const raw = await (参数.调用 ?? chatCompletion)(build事前校准消息(参数.账本, 参数.基础指令, 用户输入), {
      config, temperature: 0.2, max_tokens: config.最大token, signal: controller.signal, 标签: '剧情导演·事前校准', 避开生成管线: true,
    });
    const 中断 = 查中断();
    if (中断) return 中断;
    const 校准文本 = 解析事前校准输出(raw), 耗时毫秒 = Date.now() - 开始;
    if (!校准文本) { console.info(`[剧情导演·事前校准] PASS（${耗时毫秒}ms，维持原指令）`); return { 状态: '放行', 校准文本: '', 耗时毫秒 }; }
    console.info(`[剧情导演·事前校准] 已微调（${耗时毫秒}ms）：${校准文本}`);
    return { 状态: '已校准', 校准文本, 耗时毫秒 };
  } catch (error) {
    const 中断 = 查中断(true);
    if (中断) return 中断;
    const 原因 = 超时 ? `超时(${超时毫秒}ms)` : error instanceof Error ? error.message : String(error);
    console.warn(`[剧情导演·事前校准] 异常已静默放行原指令（${原因}）`);
    return { 状态: '跳过', 校准文本: '', 原因 };
  } finally {
    if (取消在途校准 === 本次取消) 取消在途校准 = null;
    clearTimeout(timer);
    if (外部信号) try { 外部信号.removeEventListener('abort', onExternalAbort); } catch { /* ignore */ }
    restoreUi();
  }
}
