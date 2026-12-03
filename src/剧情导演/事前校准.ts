// 剧情导演 · P8v 事前轻量校准（Pre-gen Micro-Calibrator）
// ---------------------------------------------------------------------------
// 定位：可选的极轻量生成前微调（默认关闭）。
// 仅当玩家发送新消息时，用 ~1.5k token 极速对照「原 depth 0 指令 + 势位 + 玩家刚刚发的那一句」：
//   - 无明显局势突变 → 返回 PASS，原样放行；
//   - 玩家刚亮出高层底牌 / 强行转场 / 与原指令或知情边界撞车 → 追加 1~2 句【本轮即时校准】进本次 depth 0；
//   - 绝不改账本、不写快照、不碰酒馆输入框（与 ACU 零冲突）；
//   - 等待期间点击酒馆红色停止键 → 立刻中止请求并取消本次发送，什么都不做；
//   - 接口异常或超时（非用户中止）→ Fail-Open 静默放行原指令，绝不卡死正常游玩。
import type { 导演账本, Settings } from './schema';
import type { HostPreSend } from './host';
import { chatCompletion } from './api';
import { 精选有效势位 } from './prompts';

export interface 事前校准准入参数 {
  settings: Settings;
  有效平静: boolean;
  暂停注入: boolean;
  基础指令: string;
  用户输入: string;
  type: unknown;
  options: any;
  dryRun: unknown;
}

/** 剥离 ACU / qrf_plot 剧情推进可能回写到 prompt 里的标签块，只留玩家真正输入的话 */
export function 清洗事前用户输入(raw: string): string {
  return String(raw ?? '')
    .replace(/<(?:qrf_plot|plot_guidance|recall|cb|summary_recall)\b[^>]*>[\s\S]*?<\/(?:qrf_plot|plot_guidance|recall|cb|summary_recall)>/gi, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}

const 跳过生成类型 = new Set(['quiet', 'impersonate', 'continue', 'swipe', 'regenerate']);

/** 严格过滤：只拦正常用户发送，绝不拦后台 quiet / 续写 / 重摇 / dryRun（防与 ACU、彼方、烟火互相死锁） */
export function 应执行事前校准(参数: 事前校准准入参数): { 允许: boolean; 原因?: string } {
  if (!参数.settings.启用导演 || !参数.settings.导演.事前校准) return { 允许: false, 原因: '未开启' };
  if (参数.有效平静 || 参数.暂停注入) return { 允许: false, 原因: '平静或暂停' };
  if (参数.dryRun) return { 允许: false, 原因: 'dryRun' };
  const t = String(参数.type ?? '').trim().toLowerCase();
  if (t && 跳过生成类型.has(t)) return { 允许: false, 原因: `生成类型=${t}` };
  if (参数.options?.quiet_prompt || 参数.options?.automatic_trigger) return { 允许: false, 原因: '后台或自动触发' };
  if (参数.options?.signal?.aborted) return { 允许: false, 原因: '外部信号已中止' };
  if (!String(参数.基础指令 ?? '').trim()) return { 允许: false, 原因: '无基础指令' };
  if (清洗事前用户输入(参数.用户输入).length < 2) return { 允许: false, 原因: '用户输入过短' };
  return { 允许: true };
}

/** 构造 ~1k~1.5k token 极轻量校准消息（严格跨题材、不带任何剧透真相） */
export function build事前校准消息(
  账本: 导演账本,
  基础指令: string,
  用户输入: string,
): { role: 'system' | 'user'; content: string }[] {
  const 题材 = String(账本.书纲?.题材基调 ?? '').trim();
  const 有效势位 = 精选有效势位(账本.势位与威望, 4);
  const 势位文本 = 有效势位
    .map(x => `- ${x.名}（${x.层级 || '势位'}｜${x.状态}｜威慑：${x.威慑对象 || '低层级势力'}${x.新层级敞口 ? `｜新敞口：${x.新层级敞口}` : ''}）`)
    .join('\n');
  const 清洗输入 = 清洗事前用户输入(用户输入);
  const 输入截断 = 清洗输入.length > 1200 ? `${清洗输入.slice(0, 1200)}…` : 清洗输入;

  const system =
    '你是剧情导演的「事前轻量校准器」。你只读原本准备注入主 AI 的本幕指令与玩家刚刚发出的这一句输入，判断是否存在「滞后一拍」的冲突或局势突变。\n' +
    '判断标准：\n' +
    '1. 玩家只是正常顺着当前场景推进、对话或小幅行动 → 直接输出 PASS。\n' +
    '2. 只有当玩家刚刚这一句**显著改变了局势**（例如：直接亮出高层靠山/关键底牌、强行转场到新地点、当场化解或跳过原冲突、或与原知情边界/势位层级明显撞车）时，才输出 1~2 句极简中文校准指令（总长 ≤ 120 字），告诉主 AI 本轮如何顺应玩家这一手并守住世界观与势位逻辑。\n' +
    '硬规则：严禁剧透未公开真相；严禁推翻红线；严禁输出 JSON、Markdown、解释说明或多余前缀；无需微调时只输出 PASS 四个字母。';

  const user = [
    题材 ? `【当前题材基调】${题材}` : '',
    `【原定本幕指令（depth 0）】\n${基础指令.trim()}`,
    势位文本 ? `【主角已立势位】\n${势位文本}` : '',
    `【玩家刚刚发出的输入】\n${输入截断}`,
    '请判断：无需微调输出 PASS；确需微调则直接输出 1~2 句简短校准指令。',
  ]
    .filter(Boolean)
    .join('\n\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

/** 清洗模型输出：去掉思维链、<think> 与无意义客套；PASS / 放行返回空串 */
export function 解析事前校准输出(原文: string): string {
  const 净 = String(原文 ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .trim()
    .replace(/^(?:(?:【(?:本轮即时校准|即时校准|事前校准|校准|微调)】\s*[:：]?|(?:本轮即时校准|即时校准|事前校准|本轮校准|校准指令|校准|微调)\s*[:：])\s*)+/, '')
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!净) return '';
  if (/^PASS\b/i.test(净)) return '';
  if (/^(无需校准|无需微调|无需调整|无冲突|保持原指令|直接放行|放行)[。！!.]*$/.test(净)) return '';
  return 净.length > 220 ? `${净.slice(0, 220)}…` : 净;
}

/** 优先复用「内置记忆独立接口」快模型；未启用或配置不全则回退主导演接口，最大token 完整跟随所选接口配置不额外截断（防思考模型思维链被截空） */
export function 解析事前校准接口配置(settings: Settings) {
  const 记 = settings.记忆接口;
  if (记?.独立配置 && (String(记.地址 ?? '').trim() || String(记.模型 ?? '').trim())) {
    const 限 = Number(记.最大token) > 0 ? Number(记.最大token) : settings.接口.最大token;
    const 走直连 = 记.直连跟随主接口 !== false ? !!settings.接口.直连 : (记.直连 ?? true);
    return {
      地址: String(记.地址 ?? '').trim() || settings.接口.地址,
      密钥: String(记.密钥 ?? '').trim() || settings.接口.密钥,
      模型: String(记.模型 ?? '').trim() || settings.接口.模型,
      直连: 走直连,
      流式: false,
      温度: 0.2,
      最大token: 限,
    };
  }
  return {
    地址: settings.接口.地址,
    密钥: settings.接口.密钥,
    模型: settings.接口.模型,
    直连: !!settings.接口.直连,
    流式: false,
    温度: 0.2,
    最大token: settings.接口.最大token,
  };
}

export type 事前校准结果 =
  | { 状态: '已校准'; 校准文本: string; 耗时毫秒: number }
  | { 状态: '放行'; 校准文本: ''; 耗时毫秒: number }
  | { 状态: '用户中止'; 校准文本: ''; 原因?: string }
  | { 状态: '跳过'; 校准文本: ''; 原因: string };

/** 模块级活动校准取消钩子（供切聊天等外部事件立即中止在途校准请求） */
let 取消在途校准: ((原因: string) => void) | null = null;

/** 外部中止在途的事前校准请求（不触发用户中止发送闸） */
export function 中止事前校准(原因 = '已取消'): void {
  取消在途校准?.(原因);
}

export interface 执行事前校准参数 {
  账本: 导演账本;
  settings: Settings;
  基础指令: string;
  有效平静: boolean;
  暂停注入: boolean;
  type: unknown;
  options: any;
  dryRun: unknown;
  preSend?: HostPreSend;
  /** 可选注入调用函数（供单测替换真实网络请求） */
  调用?: typeof chatCompletion;
}

export async function 执行事前校准(参数: 执行事前校准参数): Promise<事前校准结果> {
  const preSend = 参数.preSend;
  // 若用户在本次发送周期的前置阶段（例如 ACU 拦截期间）已经点过停止键，直接 0ms 标中止并退出不发请求
  if (preSend?.wasStoppedDuringCurrentSend()) {
    preSend.markSendAborted(参数.options);
    return { 状态: '用户中止', 校准文本: '', 原因: '前置阶段已被用户中止' };
  }
  const 用户输入 = preSend ? preSend.readPendingUserInput(参数.options) : String(参数.options?.prompt ?? '');
  const 准入 = 应执行事前校准({
    settings: 参数.settings,
    有效平静: 参数.有效平静,
    暂停注入: 参数.暂停注入,
    基础指令: 参数.基础指令,
    用户输入,
    type: 参数.type,
    options: 参数.options,
    dryRun: 参数.dryRun,
  });
  if (!准入.允许) {
    return { 状态: '跳过', 校准文本: '', 原因: 准入.原因 ?? '不满足条件' };
  }

  const controller = new AbortController();
  let 用户主动中止 = false;
  let 超时 = false;
  let 外部取消原因 = '';

  const 外部信号: AbortSignal | undefined = 参数.options?.signal;
  const onExternalAbort = () => {
    if (外部取消原因) return;
    用户主动中止 = true;
    controller.abort();
  };
  if (外部信号) {
    if (外部信号.aborted) {
      preSend?.markSendAborted(参数.options);
      return { 状态: '用户中止', 校准文本: '' };
    }
    外部信号.addEventListener('abort', onExternalAbort, { once: true });
  }

  const restoreUi = preSend
    ? preSend.beginStopButtonUi(() => {
        if (超时 || 外部取消原因) return;
        用户主动中止 = true;
        controller.abort();
      })
    : () => {};

  const 本次取消 = (原因: string) => {
    if (外部取消原因) return;
    外部取消原因 = String(原因 ?? '').trim() || '已取消';
    restoreUi();
    controller.abort();
  };
  取消在途校准 = 本次取消;

  const 超时毫秒 = Math.max(2000, Number(参数.settings.导演.事前校准超时毫秒) || 8000);
  const timer = setTimeout(() => {
    超时 = true;
    restoreUi();
    controller.abort();
  }, 超时毫秒);

  const 开始 = Date.now();
  try {
    const messages = build事前校准消息(参数.账本, 参数.基础指令, 用户输入);
    const config = 解析事前校准接口配置(参数.settings);
    const 请求函数 = 参数.调用 ?? chatCompletion;
    const raw = await 请求函数(messages, {
      config,
      temperature: 0.2,
      max_tokens: config.最大token,
      signal: controller.signal,
      标签: '剧情导演·事前校准',
      避开生成管线: true,
    });
    if (外部取消原因) {
      console.info(`[剧情导演·事前校准] 已外部取消（${外部取消原因}）`);
      return { 状态: '跳过', 校准文本: '', 原因: 外部取消原因 };
    }
    if (用户主动中止) {
      preSend?.markSendAborted(参数.options);
      return { 状态: '用户中止', 校准文本: '' };
    }
    const 校准文本 = 解析事前校准输出(raw);
    const 耗时毫秒 = Date.now() - 开始;
    if (!校准文本) {
      console.info(`[剧情导演·事前校准] PASS（${耗时毫秒}ms，维持原指令）`);
      return { 状态: '放行', 校准文本: '', 耗时毫秒 };
    }
    console.info(`[剧情导演·事前校准] 已微调（${耗时毫秒}ms）：${校准文本}`);
    return { 状态: '已校准', 校准文本, 耗时毫秒 };
  } catch (error) {
    if (外部取消原因) {
      console.info(`[剧情导演·事前校准] 已外部取消（${外部取消原因}）`);
      return { 状态: '跳过', 校准文本: '', 原因: 外部取消原因 };
    }
    if (用户主动中止) {
      preSend?.markSendAborted(参数.options);
      console.info('[剧情导演·事前校准] 用户已点击中止，取消本次发送');
      return { 状态: '用户中止', 校准文本: '' };
    }
    const 原因 = 超时 ? `超时(${超时毫秒}ms)` : error instanceof Error ? error.message : String(error);
    console.warn(`[剧情导演·事前校准] 异常已静默放行原指令（${原因}）`);
    return { 状态: '跳过', 校准文本: '', 原因 };
  } finally {
    if (取消在途校准 === 本次取消) 取消在途校准 = null;
    clearTimeout(timer);
    if (外部信号) {
      try {
        外部信号.removeEventListener('abort', onExternalAbort);
      } catch {
        // 忽略
      }
    }
    restoreUi();
  }
}
