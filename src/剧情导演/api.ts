import { useHost } from './host';
import { getSettings } from './settings';
import type { ApiConfig, EmbeddingApiConfig } from './schema';
import { toastWarning } from './toast';

export function normalizeBaseUrl(url: string): string {
  const raw = (url ?? '').trim();
  if (!raw) return '';
  if (raw.endsWith('#')) return raw.slice(0, -1).trim().replace(/\/+$/, '');
  const trimmed = raw.replace(/\/+$/, '');
  if (!trimmed) return '';
  // 路径中已包含版本段（如 /v1、/v2/tokenplan/personal、/v1beta/openai、/api/v3）时不再强行补 /v1
  return /\/v\d+(?:[a-z]+\d*)?(?:\/|$)/i.test(trimmed) ? trimmed : `${trimmed}/v1`;
}

/** 脱敏接口地址(隐藏 token/key 查询参数) */
export function maskBaseUrl(url: string): string {
  const value = String(url || '').trim();
  return value.replace(/([?&](?:key|token|api_key|apiKey|apikey)=)[^&]*/gi, '$1***');
}

export const 直连超时 = 300_000;

let 直连降级 = false;
const 直连降级地址集 = new Set<string>();
let 活跃酒馆转发计数 = 0;

export const 导演正在酒馆转发 = (): boolean => 活跃酒馆转发计数 > 0;
export const 直连是否已降级 = (): boolean => 直连降级;
export function 重置直连降级(): void {
  直连降级 = false;
  直连降级地址集.clear();
}

function authHeaders(key: string): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const k = String(key ?? '').trim();
  if (k) h.Authorization = `Bearer ${k}`;
  return h;
}

function formatHttpErr(status: number, body: string): string {
  let msg = String(body ?? '').slice(0, 300);
  try {
    const d = JSON.parse(body);
    const detail = d?.error?.message ?? d?.message;
    if (detail) msg = String(detail).slice(0, 300);
  } catch { /* ignore */ }
  return `${status}: ${msg || '未知错误'}`;
}

const PAYLOAD_KEYS = ['章回', '伏笔', '冲突', '弧线', '下一幕', '上一幕核验', '上一幕节拍', '角色命运'];

function extractToolPayload(calls: any): string {
  if (!Array.isArray(calls) || !calls.length) return '';
  for (const c of calls) {
    const raw = c?.function?.arguments ?? c?.arguments;
    if (typeof raw === 'string' && raw.trim()) {
      const s = raw.trim();
      try {
        const obj = JSON.parse(s);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          const ks = Object.keys(obj);
          if (ks.length === 1 && !PAYLOAD_KEYS.includes(ks[0])) {
            const v = obj[ks[0]];
            if (typeof v === 'string' && v.trim().startsWith('{')) return v.trim();
            if (v && typeof v === 'object') return JSON.stringify(v);
          }
        }
      } catch { /* ignore */ }
      return s;
    }
    if (raw && typeof raw === 'object') return JSON.stringify(raw);
  }
  return '';
}

function pickContent(choice: any): string {
  const tp = extractToolPayload(choice?.message?.tool_calls);
  const c = choice?.message?.content;
  const text = typeof c === 'string' && c
    ? c
    : Array.isArray(c)
      ? c.map((p: any) => (typeof p === 'string' ? p : p?.text ?? p?.content ?? '')).filter(Boolean).join('')
      : [choice?.text, choice?.message?.text, choice?.message?.content_text].find(v => typeof v === 'string' && v) ?? '';
  return tp && !text.includes('{') ? tp : (text || tp);
}

function emptyBodyReason(choice: any, data: any): string {
  const finish = choice?.finish_reason;
  const snippet = JSON.stringify(data)?.slice(0, 300);
  if (choice?.message?.reasoning_content) {
    return `模型只返回了推理内容而没有正文(reasoning_content 非空, finish_reason=${finish})。通常是「最大输出Token」被推理占满, 请调大或换非推理模型。\n响应摘要: ${snippet}`;
  }
  const n = Array.isArray(data?.choices) ? data.choices.length : 0;
  return `choices 数量=${n}, finish_reason=${finish}, content 为空。请检查模型名是否正确。\n响应摘要: ${snippet}`;
}

const isConnErr = (e: unknown): boolean =>
  /Failed to fetch|NetworkError|Load failed|TypeError|无法连接到接口地址|CORS|跨域|ERR_NETWORK/i.test(
    e instanceof Error ? `${e.name} ${e.message}` : String(e),
  );

const reqCtx = (模型?: string, 最大token?: number): string => {
  const main = getSettings().接口;
  return `模型=${(模型 ?? main.模型) || '(未选)'}, 最大token=${最大token ?? main.最大token}`;
};

const policyHint = (msg: string): string =>
  /violat|prohibit|policy|sensitive words|unsupported content|content filter/i.test(msg)
    ? '\n(疑似被接口/模型的内容政策拦截——可尝试换用其他模型)'
    : '';

async function withTimeout<T>(
  ext: AbortSignal | undefined,
  ms: number,
  timeoutMsg: string,
  fn: (signal: AbortSignal) => Promise<T>,
  abortMsg = '用户已中断本次导演推进',
): Promise<T> {
  if (ext?.aborted) throw Error(abortMsg);
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  ext?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fn(ctrl.signal);
  } catch (e) {
    if (ext?.aborted) throw Error(abortMsg, { cause: e });
    if (ctrl.signal.aborted || (e instanceof Error && e.name === 'AbortError')) throw Error(timeoutMsg, { cause: e });
    throw e;
  } finally {
    clearTimeout(timer);
    ext?.removeEventListener('abort', onAbort);
  }
}

export async function fetchModelList(configOverride?: Pick<ApiConfig, '地址' | '密钥' | '直连'>): Promise<string[]> {
  const { 地址, 密钥, 直连 } = configOverride ?? getSettings().接口;
  const base = normalizeBaseUrl(地址);
  if (!base) throw Error('请先填写接口地址');
  if (直连 && (configOverride ? true : !直连降级)) {
    let res: Response;
    try {
      res = await withTimeout(undefined, 30_000, '获取模型列表超时(30 秒)', s => fetch(`${base}/models`, { headers: authHeaders(密钥), signal: s }));
    } catch (e) {
      if (e instanceof Error && e.message.includes('超时')) throw e;
      throw Error('无法连接到接口地址, 请检查地址是否正确或接口是否允许跨域(CORS)', { cause: e });
    }
    if (!res.ok) throw Error(`获取模型列表失败 (${formatHttpErr(res.status, await res.text())})`);
    const data = await res.json();
    return (data?.data ?? []).map((m: any) => (typeof m === 'string' ? m : m?.id)).filter((id: any): id is string => typeof id === 'string' && !!id);
  }
  try {
    return await useHost().model.list({ apiurl: base, key: 密钥 });
  } catch (e) {
    throw Error('通过酒馆服务器获取模型列表失败, 请检查地址与密钥', { cause: e });
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  signal?: AbortSignal;
  temperature?: number;
  max_tokens?: number;
  /** 可选：覆盖默认主导演接口（P8p 导演内置记忆专用模型） */
  config?: Partial<ApiConfig>;
  /** 可选：日志标签（默认「剧情导演」） */
  标签?: string;
  /**
   * 避开 TavernHelper.generateRaw 生成管线（用于 GENERATION_AFTER_COMMANDS 内的事前校准）：
   * 走酒馆转发时直接 POST `/api/backends/chat-completions/generate`，绝不重入 Generate() 引发死循环卡死。
   */
  避开生成管线?: boolean;
}

let reqSeq = 0;
function logReq(mode: string, chars: number, maxTokens: number, stream: boolean, tag = '剧情导演') {
  console.info(`[${tag}] 请求 #${++reqSeq} 发出 · ${mode} · 提示 ${chars} 字 · max_tokens ${maxTokens} · 流式 ${stream ? '是' : '否'}`);
}

async function parseChatJson(res: Response): Promise<string> {
  if (!res.ok) {
    const errText = formatHttpErr(res.status, await res.text());
    throw Error(`请求失败 (${errText})${policyHint(errText)}`);
  }
  const data = await res.json();
  if (data?.error) {
    const m = typeof data.error === 'string' ? data.error : data.error?.message ?? JSON.stringify(data.error);
    throw Error(`接口返回错误: ${String(m).slice(0, 300)}${policyHint(String(m))}`);
  }
  const content = pickContent(data?.choices?.[0]);
  if (!content) throw Error(`响应中没有找到有效的正文内容。${emptyBodyReason(data?.choices?.[0], data)}`);
  return content;
}

async function readSse(res: Response, ctx?: string): Promise<string> {
  if (!res.ok) {
    const errText = formatHttpErr(res.status, await res.text());
    throw Error(`请求失败 (${errText})${policyHint(errText)}`);
  }
  if (!res.body) throw Error('接口不支持流式响应(body 为空), 请关闭「流式」后重试');
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let content = '', reasoning = '', buf = '';
  const tools = new Map<number, string>();
  const feed = (blk: string) => {
    const payload = blk.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).replace(/^ /, '')).join('\n').trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const d = JSON.parse(payload)?.choices?.[0]?.delta ?? {};
      if (typeof d.content === 'string') content += d.content;
      if (typeof d.reasoning_content === 'string') reasoning += d.reasoning_content;
      if (Array.isArray(d.tool_calls)) {
        for (const tc of d.tool_calls) {
          const i = Number(tc?.index) || 0;
          const frag = typeof tc?.function?.arguments === 'string' ? tc.function.arguments : '';
          if (frag) tools.set(i, (tools.get(i) ?? '') + frag);
        }
      }
    } catch { /* ignore */ }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    for (let idx = buf.search(/\r?\n\r?\n/); idx >= 0; idx = buf.search(/\r?\n\r?\n/)) {
      feed(buf.slice(0, idx));
      buf = buf.slice(idx).replace(/^\r?\n\r?\n/, '');
    }
  }
  buf += dec.decode();
  if (buf.trim()) feed(buf);
  const tp = tools.size ? extractToolPayload([...tools.entries()].sort((a, b) => a[0] - b[0]).map(([, a]) => ({ function: { arguments: a } }))) : '';
  if (tp && !content.includes('{')) content = tp;
  if (!content) {
    throw Error(
      reasoning
        ? `响应中没有找到有效的正文内容。模型只返回了推理内容(${reasoning.length} 字)而没有正文, 请调大「最大输出Token」。`
        : `响应中没有找到有效的正文内容(${ctx ?? reqCtx()})。请检查模型名是否正确、是否支持当前参数。`,
    );
  }
  return content;
}

export async function chatCompletion(messages: ChatMessage[], options: ChatOptions = {}): Promise<string> {
  const main = getSettings().接口;
  const ov = options.config;
  const 地址 = ov?.地址 ?? main.地址;
  const 密钥 = ov?.密钥 ?? main.密钥;
  const 模型 = ov?.模型 ?? main.模型;
  const 温度 = options.temperature ?? ov?.温度 ?? main.温度;
  const 最大token = options.max_tokens ?? ov?.最大token ?? main.最大token;
  const 流式 = ov?.流式 ?? main.流式 ?? false;
  const 允许直连 = ov?.直连 ?? main.直连 ?? true;
  const tag = options.标签 ?? '剧情导演';

  const diag = 诊断接口配置({ 地址, 密钥, 模型 });
  const base = diag.可用 ? normalizeBaseUrl(地址) : '';
  if (!diag.可用 || !base) {
    const err = Error(diag.可用 ? '接口地址不合法: 需要以 http:// 或 https:// 开头(末尾自动补 /v1)' : diag.提示);
    err.name = '接口配置';
    throw err;
  }

  const sig = options.signal;
  if (sig?.aborted) throw Error('用户已中断本次导演推进');
  const chars = messages.reduce((s, m) => s + String(m.content ?? '').length, 0);
  const msgs = messages.map(m => ({ role: m.role, content: m.content }));

  if (允许直连 && !直连降级地址集.has(base) && (ov ? true : !直连降级)) {
    logReq('直连', chars, 最大token, 流式, tag);
    try {
      return await withTimeout(sig, 直连超时, '直连请求超时(300 秒)', async s => {
        let res: Response;
        try {
          res = await fetch(`${base}/chat/completions`, {
            method: 'POST',
            headers: authHeaders(密钥),
            body: JSON.stringify({ model: 模型, messages: msgs, stream: 流式, temperature: 温度, max_tokens: 最大token }),
            signal: s,
          });
        } catch (e) {
          if (sig?.aborted || (e instanceof Error && e.name === 'AbortError')) throw e;
          throw Error(`无法连接到接口地址(${reqCtx(模型, 最大token)}), 请检查地址是否正确、或该接口是否允许浏览器跨域(CORS)`, { cause: e });
        }
        return 流式 ? readSse(res, reqCtx(模型, 最大token)) : parseChatJson(res);
      });
    } catch (e) {
      if (sig?.aborted || !isConnErr(e)) throw e;
      直连降级地址集.add(base);
      if (!ov) {
        直连降级 = true;
        toastWarning('直连不通（接口多半不允许浏览器跨域），本轮改走酒馆转发。想固定用转发，到设置里关掉「直连」。', '剧情导演');
      }
      console.warn(`[${tag}] 直连不通, 本轮改走酒馆转发:`, e);
    }
  }

  if (options?.避开生成管线) {
    const proxyFn = useHost().preSend?.proxyChatCompletion;
    if (!proxyFn) throw Error('当前宿主环境不支持酒馆后端转发端点(/api/backends/chat-completions/generate)');
    logReq('酒馆后端转发', chars, 最大token, false, tag);
    const body: Record<string, unknown> = {
      messages: msgs, model: 模型, max_tokens: 最大token, temperature: 温度, stream: false,
      chat_completion_source: 'custom', custom_url: base, reverse_proxy: base, proxy_password: '',
      custom_include_headers: 密钥.trim() ? `Authorization: Bearer ${密钥.trim()}` : '',
      group_names: [], include_reasoning: false, enable_web_search: false, request_images: false,
    };
    return withTimeout(sig, 直连超时, '酒馆后端转发请求超时', async s => {
      let res: Response;
      try {
        res = await proxyFn(body, s);
      } catch (e) {
        if (sig?.aborted || (e instanceof Error && e.name === 'AbortError')) throw e;
        throw Error(`无法连接到酒馆后端转发接口(${reqCtx(模型, 最大token)})`, { cause: e });
      }
      return parseChatJson(res);
    });
  }

  let userInput = '';
  if (msgs[msgs.length - 1]?.role === 'user') userInput = msgs.pop()!.content;
  const genId = `daoyan_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  logReq('酒馆转发', chars, 最大token, 流式, tag);
  const stop = () => { try { useHost().model.stop(genId); } catch { /* ignore */ } };
  const cancel = new Promise<never>((_, rej) => sig?.addEventListener('abort', () => rej(Error('用户已中断本次导演推进')), { once: true }));
  sig?.addEventListener('abort', stop, { once: true });
  活跃酒馆转发计数++;
  try {
    const res = await Promise.race([
      useHost().model.raw({
        generation_id: genId, user_input: userInput, should_silence: true, should_stream: 流式, max_chat_history: 0,
        custom_api: { apiurl: base, key: 密钥.trim(), model: 模型, source: 'openai', temperature: 温度, max_tokens: 最大token },
        ordered_prompts: msgs,
      }),
      cancel,
    ]);
    const rawContent = typeof res === 'string' ? res : (res as { content?: string })?.content ?? '';
    const tp = typeof res === 'object' && res !== null ? extractToolPayload((res as { tool_calls?: any }).tool_calls) : '';
    const content = tp && !rawContent.includes('{') ? tp : (rawContent || tp);
    if (!content) {
      throw Error(`响应中没有找到有效的正文内容(${reqCtx(模型, 最大token)})。可能是推理模型把最大输出Token用尽(无正文), 或模型不支持当前参数。请调大「最大输出Token」或更换模型后重试。`);
    }
    return content;
  } catch (e) {
    if (sig?.aborted) throw Error('用户已中断本次导演推进', { cause: e });
    if (e instanceof Error && /无法连接到|接口返回错误|响应中|获取模型|直连/.test(e.message)) throw e;
    if (e instanceof Error && /Gateway|timeout|time-out|超时/i.test(e.message)) {
      throw Error(`生成超时(可能是模型思维链/推理过长或接口负载高)。调小「最大输出Token」后重试。原始错误: ${e.message}`, { cause: e });
    }
    const msg = e instanceof Error ? e.message : String(e);
    throw Error(`通过酒馆服务器请求失败(${reqCtx(模型, 最大token)}): ${msg}${policyHint(msg)}`, { cause: e });
  } finally {
    活跃酒馆转发计数 = Math.max(0, 活跃酒馆转发计数 - 1);
    sig?.removeEventListener('abort', stop);
  }
}

export type 接口问题类别 = '正常' | '地址未配置' | '地址不合法' | '密钥未配置' | '模型未选择';
export interface 接口诊断 { 可用: boolean; 类别: 接口问题类别; 提示: string; }

export function 诊断接口配置(配置: { 地址?: string; 密钥?: string; 模型?: string } | null | undefined): 接口诊断 {
  const 地址 = String(配置?.地址 ?? '').trim();
  const 密钥 = String(配置?.密钥 ?? '').trim();
  const 模型 = String(配置?.模型 ?? '').trim();
  if (!地址) return { 可用: false, 类别: '地址未配置', 提示: '接口地址未配置: 请填写 OpenAI 兼容地址(末尾自动补 /v1)' };
  if (!/^https?:\/\//i.test(地址)) return { 可用: false, 类别: '地址不合法', 提示: `接口地址不合法: ${maskBaseUrl(地址)}(需要以 http:// 或 https:// 开头)` };
  if (!密钥) return { 可用: false, 类别: '密钥未配置', 提示: '接口密钥未配置: 空密钥会让每一轮都静默 401 —— 插件看着装好了, 实际一轮都不会生效' };
  if (!模型) return { 可用: false, 类别: '模型未选择', 提示: '模型未选择: 请先「获取模型列表」再选一个模型' };
  return { 可用: true, 类别: '正常', 提示: '接口配置齐备' };
}

export type 失败类别 = '密钥错' | '地址错' | '参数错' | '超时' | '未连上' | '正文空' | '未知';

const ERR_RULES: [RegExp, 失败类别, string][] = [
  [/没有找到有效的正文|正文内容|正文为空|empty content/i, '正文空', '接口通了但正文为空 —— 推理模型会把输出预算先花在思维链上: 请把「最大输出Token」调大(回退值 ≥16384), 或换非推理模型'],
  [/401|403|unauthor|invalid[\s_-]*(api[\s_-]*)?key|api[_-]?key|密钥|鉴权/i, '密钥错', '密钥被拒(401/403): 请核对密钥是否正确、是否过期'],
  [/404|not found|unknown model|模型不存在|接口地址/i, '地址错', '地址或模型名不对(404): 请核对接口地址(含 /v1)与模型名'],
  [/400|invalid|参数|max_tokens|maximum context|too large|context length/i, '参数错', '参数被拒(400): 常见是「最大输出Token」超过端点上限 —— 请调小(回退值 ≥16384)'],
  [/timeout|time-out|超时|Gateway|502|503|504/i, '超时', '请求超时或网关错误: 可能是推理模型思考过长/接口负载高, 稍后重试'],
  [/无法连接|ECONN|ENOTFOUND|fetch failed|network/i, '未连上', '连不上接口: 请检查地址可达性与网络/代理'],
];

export function 分类接口错误(文本: string): { 类别: 失败类别; 提示: string } {
  const s = String(文本 ?? '');
  const hit = ERR_RULES.find(([re]) => re.test(s));
  return hit ? { 类别: hit[1], 提示: hit[2] } : { 类别: '未知', 提示: `未识别的失败: ${s}` };
}

export interface 测试连接结果 { 可用: boolean; 类别: 接口问题类别 | 失败类别; 提示: string; 探测: string[]; }
export const 短探测预算 = 512;

export async function 测试连接(configOverride?: Partial<ApiConfig>): Promise<测试连接结果> {
  const cfg = configOverride ? { ...getSettings().接口, ...configOverride } : getSettings().接口;
  const diag = 诊断接口配置(cfg);
  if (!diag.可用) return { 可用: false, 类别: diag.类别, 提示: diag.提示, 探测: [`配置校验: 未通过 → ${diag.类别}`] };
  const 探测 = [`配置校验: 通过(地址 ${maskBaseUrl(cfg.地址)}, 模型 ${cfg.模型}, 最大token ${cfg.最大token})`];
  const probe = async (budget: number): Promise<{ 正文: string; 错: string; 类别?: 失败类别; 提示?: string }> => {
    try {
      const 正文 = await chatCompletion([{ role: 'user', content: '回复两个字: 就绪' }], {
        max_tokens: budget,
        ...(configOverride ? { config: cfg, 标签: '剧情导演·记忆测试' } : {}),
      });
      return { 正文, 错: '' };
    } catch (e) {
      const 错 = e instanceof Error ? e.message : String(e);
      return { 正文: '', 错, ...分类接口错误(错) };
    }
  };
  const s = await probe(短探测预算);
  探测.push(`小预算探测(max_tokens=${短探测预算}): ${s.正文 ? `返回正文「${s.正文.trim()}」` : `失败 → ${s.类别}`}`);
  if (s.正文) return { 可用: true, 类别: '正常', 提示: '接口可用(小预算探测即返回正文)', 探测 };
  if (s.类别 && s.类别 !== '正文空') return { 可用: false, 类别: s.类别, 提示: s.提示 ?? s.错, 探测 };

  const f = await probe(cfg.最大token);
  探测.push(`满预算探测(max_tokens=${cfg.最大token}): ${f.正文 ? `返回正文「${f.正文.trim()}」` : `失败 → ${f.类别}`}`);
  if (f.正文) return { 可用: true, 类别: '正常', 提示: `接口可用, 但小预算(${短探测预算})下正文为空 —— 推理模型思维链吃满预算。当前 max_token=${cfg.最大token} 已通过, 请不要调小(保持 ≥16384)`, 探测 };
  if (f.类别 === '参数错') return { 可用: false, 类别: '参数错', 提示: `端点不接受 max_token=${cfg.最大token}(参数错): 请调小(回退值 ≥16384)`, 探测 };
  if (f.类别 && f.类别 !== '正文空') return { 可用: false, 类别: f.类别, 提示: f.提示 ?? f.错, 探测 };
  return { 可用: false, 类别: '正文空', 提示: `两次探测均无正文: 请调大「最大输出Token」(当前 ${cfg.最大token}, 回退值 ≥16384)或换非推理模型`, 探测 };
}

/** 构造向量端点 URL（兼容已带 /embeddings 或以 # 强制原样的地址） */
export function 构造向量端点(地址: string): string {
  const base = normalizeBaseUrl(地址);
  if (!base) return '';
  return /\/embeddings$/i.test(base) ? base : `${base}/embeddings`;
}

/** 构造拉取模型列表用的向量基址（用户若直接贴了 .../v1/embeddings，自动剥掉末尾 /embeddings，避免 /embeddings/models 404） */
export function 向量模型列表基址(地址: string): string {
  const raw = String(地址 ?? '').trim();
  if (!raw) return '';
  return raw.replace(/\/embeddings\/?#?$/i, '');
}

export async function fetchEmbeddings(
  texts: string[],
  config: Pick<EmbeddingApiConfig, '地址' | '密钥' | '模型' | '超时毫秒'>,
  options: { signal?: AbortSignal; 超时覆盖毫秒?: number } = {},
): Promise<number[][]> {
  if (!Array.isArray(texts) || !texts.length) return [];
  const url = 构造向量端点(config.地址);
  if (!url) throw new Error('向量接口地址未填写');
  const model = String(config.模型 ?? '').trim();
  if (!model) throw new Error('向量模型名未填写');
  const timeoutMs = Math.max(2000, Math.min(60000, Number(options.超时覆盖毫秒 ?? config.超时毫秒) || 15000));
  return withTimeout(options.signal, timeoutMs, `向量接口超时（${timeoutMs}ms）`, async signal => {
    const res = await fetch(url, { method: 'POST', headers: authHeaders(config.密钥), body: JSON.stringify({ model, input: texts }), signal });
    const text = await res.text();
    if (!res.ok) throw new Error(formatHttpErr(res.status, text));
    let data: any;
    try { data = JSON.parse(text); } catch { throw new Error(`向量接口返回非 JSON: ${text.slice(0, 200)}`); }
    const items = Array.isArray(data?.data) ? data.data : [];
    if (items.length < texts.length) throw new Error(`向量返回条数不足（请求 ${texts.length} 条，返回 ${items.length} 条）`);
    const sorted = [...items].sort((a, b) => (Number(a?.index) || 0) - (Number(b?.index) || 0));
    return texts.map((_, i) => {
      const emb = sorted[i]?.embedding;
      if (!Array.isArray(emb) || !emb.length || !Number.isFinite(Number(emb[0]))) throw new Error(`第 ${i + 1} 条向量格式无效`);
      return emb.map((v: unknown) => Number(v) || 0);
    });
  });
}

export async function 测试向量连接(
  config: Pick<EmbeddingApiConfig, '地址' | '密钥' | '模型' | '超时毫秒'>,
): Promise<{ 可用: boolean; 维度?: number; 提示: string }> {
  if (!构造向量端点(config.地址)) return { 可用: false, 提示: '请先填写向量接口地址' };
  if (!String(config.模型 ?? '').trim()) return { 可用: false, 提示: '请先填写或选择向量模型名' };
  const t0 = Date.now();
  try {
    const [vec] = await fetchEmbeddings(['剧情导演向量召回连通性测试'], config, { 超时覆盖毫秒: Math.max(Number(config.超时毫秒) || 15000, 15000) });
    return { 可用: true, 维度: vec.length, 提示: `向量接口可用（${vec.length} 维，耗时 ${Date.now() - t0}ms，模型 ${config.模型}）` };
  } catch (e) {
    return { 可用: false, 提示: `向量接口测试失败: ${e instanceof Error ? e.message : String(e)}` };
  }
}
