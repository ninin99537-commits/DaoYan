import { parse as parseJson5 } from 'json5';
import { 去信封 } from '../共用/去信封';

function 扫描字符串尾(text: string, startQuote: number): number {
  for (let i = startQuote + 1, esc = false; i < text.length; i++) {
    const ch = text[i];
    if (esc) esc = false;
    else if (ch === '\\') esc = true;
    else if (ch === '"') return i;
  }
  return -1;
}

function sliceBalancedCandidates(text: string): string[] {
  const out: string[] = [];
  for (let start = text.indexOf('{'); start !== -1; ) {
    let depth = 0, closed = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') { const end = 扫描字符串尾(text, i); if (end < 0) break; i = end; }
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) { out.push(text.slice(start, i + 1)); start = text.indexOf('{', i + 1); closed = true; break; }
    }
    if (!closed) break;
  }
  return out;
}

const PAYLOAD_KEYS = ['章回', '伏笔', '冲突', '弧线', '下一幕', '上一幕核验', '上一幕节拍', '张力校正', 'chapter', 'seeds', 'conflicts', 'arcs'];
const looksLikeDirectorPayload = (v: any): boolean => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).some(k => PAYLOAD_KEYS.includes(k));

const TOP_KEY_ALIASES: Record<string, string> = {
  chapter: '章回', chapters: '章回', act: '章回', seeds: '伏笔', seed: '伏笔', foreshadow: '伏笔', foreshadows: '伏笔',
  conflicts: '冲突', conflict: '冲突', arcs: '弧线', arc: '弧线', character_arcs: '弧线', 角色弧线: '弧线', 人物弧线: '弧线',
  命运册: '角色命运', 势位: '势位与威望', 威望: '势位与威望', 名望: '势位与威望', 势位威望: '势位与威望',
  利益交换: '诱惑交易', 灰色同盟: '诱惑交易', 交易: '诱惑交易', next_act: '下一幕', next: '下一幕', next_beat: '下一幕',
  verification: '上一幕核验', verify: '上一幕核验', last_beat: '上一幕节拍', tension: '张力校正', tension_correction: '张力校正',
};

const SECTION_ALIASES: Record<string, Record<string, string>> = {
  章回: { chapter: '章号', theme: '主题', climax: '计划高潮', progress: '进度' },
  伏笔: { id: '编号', content: '内容', status: '状态', window: '回收窗口', recovery_window: '回收窗口', conflict: '关联冲突' },
  冲突: { name: '名', opponent: '对立面', stakes: '赌注', intensity: '强度', stage: '阶段', next: '下一步' },
  弧线: { character: '角色', gap: '缺口', stage: '阶段', opportunity: '下一步契机' },
  下一幕: { beat: '节拍', requirement: '硬性要求', requirements: '硬性要求', seeds: '伏笔现场', foreshadowing: '伏笔现场', forbidden: '禁止事项', prohibitions: '禁止事项' },
};

const remapKeys = (v: any, aliases: Record<string, string>): any =>
  !v || typeof v !== 'object' || Array.isArray(v) ? v : Object.fromEntries(Object.entries(v).map(([k, item]) => [aliases[k] ?? k, item]));

function normalizeKeyAliases(parsed: any): any {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return parsed;
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(parsed)) {
    const target = TOP_KEY_ALIASES[key] ?? key;
    const normalizedVal = (key === '利益交换' || key === '灰色同盟') && Array.isArray(value)
      ? value.map(item => (item && typeof item === 'object' && !('性质' in item) ? { ...item, 性质: '利益交换' } : item))
      : value;
    out[target] = Array.isArray(out[target]) && Array.isArray(normalizedVal) ? [...out[target], ...normalizedVal] : normalizedVal;
  }
  for (const k of ['章回', '下一幕'] as const) if (out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = remapKeys(out[k], SECTION_ALIASES[k]);
  for (const s of ['伏笔', '冲突', '弧线'] as const) if (Array.isArray(out[s])) out[s] = out[s].map((item: any) => remapKeys(item, SECTION_ALIASES[s]));
  return out;
}

const THINKING_FIELD_KEYS = ['静默思考流程', '思考流程', '思考过程', '思维链', '推理过程'];

function escapeRawControlCharsInStrings(text: string): string {
  const src = String(text ?? '');
  let out = '', inString = false, escaped = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inString) {
      if (escaped) { out += ch; escaped = false; }
      else if (ch === '\\') { out += ch; escaped = true; }
      else if (ch === '"') { out += ch; inString = false; }
      else {
        const code = ch.charCodeAt(0);
        out += code === 0x0a ? '\\n' : code === 0x0d ? '\\r' : code === 0x09 ? '\\t' : code < 0x20 ? `\\u${code.toString(16).padStart(4, '0')}` : ch;
      }
      continue;
    }
    if (ch === '"') inString = true;
    out += ch;
  }
  return out;
}

function stripThinkingFields(text: string): string {
  let result = String(text ?? '');
  for (const key of THINKING_FIELD_KEYS) {
    const keyRe = new RegExp(`"${key}"\\s*:`, 'g');
    for (let match = keyRe.exec(result); match; match = keyRe.exec(result)) {
      const valueStart = keyRe.lastIndex;
      let end = -1, endWithComma = false;
      for (let i = valueStart; i < result.length; i++) if (result[i] === ',' && /^\s*\n\s*"/.test(result.slice(i + 1))) { end = i; break; }
      if (end === -1) { const closeIdx = result.lastIndexOf('}'); if (closeIdx > valueStart) { end = closeIdx; endWithComma = true; } }
      if (end === -1) break;
      result = result.slice(0, match.index) + result.slice(end + (endWithComma ? 0 : 1)).replace(/^\s*/, '');
      keyRe.lastIndex = 0;
    }
  }
  return result;
}

const 字符计数 = (text: string, re: RegExp) => (text.match(re) ?? []).length;
const 括号诊断 = (text: string): string => {
  const 左 = 字符计数(text, /\{/g), 右 = 字符计数(text, /\}/g), 引号 = 字符计数(text, /"/g);
  return `诊断: '{' ${左} / '}' ${右} / '"' ${引号}${引号 % 2 ? '(奇数←字符串状态被打翻)' : 左 > 右 ? '(左多←截断)' : ''}`;
};

function repairBraceAndKnowKey(text: string, fixStrayClose: boolean): string {
  const stack: ('{' | '[')[] = [], 键头 = /^\s*,\s*"[^"\r\n:{}[\]]{1,40}"\s*:/;
  let out = '', lastNonWs = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      const end = 扫描字符串尾(text, i);
      if (end < 0) return out + text.slice(i);
      const token = text.slice(i, end + 1), val = text.slice(i + 1, end);
      const 缺键 = stack[stack.length - 1] === '{' && (lastNonWs === ',' || lastNonWs === '{') && (val === '知道' || val === '不知道' || val === '不确定') && /^\s*[,}]/.test(text.slice(end + 1));
      out += 缺键 ? `"知道吗":${token}` : token;
      lastNonWs = '"'; i = end; continue;
    }
    if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === ']') { if (stack[stack.length - 1] === '[') stack.pop(); }
    else if (ch === '}') {
      if (fixStrayClose && stack.length >= 2 && stack[stack.length - 1] === '{' && stack[stack.length - 2] === '[' && 键头.test(text.slice(i + 1))) continue;
      if (stack[stack.length - 1] === '{') stack.pop();
    }
    if (!/\s/.test(ch)) lastNonWs = ch;
    out += ch;
  }
  return out;
}

function repairStructuralSlips(text: string): string {
  const fixed = 字符计数(text, /"/g) % 2 === 1 ? text.replace(/([{,]\s*"[^"\r\n:{}[\]]{1,40}):(\s*(?:true|false|null|-?\d+(?:\.\d+)?|["[{]))/g, '$1":$2') : text;
  return repairBraceAndKnowKey(fixed, 字符计数(fixed, /\}/g) > 字符计数(fixed, /\{/g));
}

function tryParseCandidates(candidates: string[]): { director: any; hasDirector: boolean; fallback: any; hasFallback: boolean; lastError: unknown } {
  let fallback: any = null, hasFallback = false, lastError: unknown = null;
  const parsers = [(t: string) => JSON.parse(t), (t: string) => parseJson5(t)];
  for (const candidate of candidates) {
    const stripped = stripThinkingFields(candidate);
    const variants = [...new Set([...(stripped !== candidate ? [escapeRawControlCharsInStrings(stripped), stripped] : []), escapeRawControlCharsInStrings(candidate), candidate])];
    for (const variant of variants) {
      for (const parse of parsers) {
        try {
          const normalized = normalizeKeyAliases(parse(variant));
          if (looksLikeDirectorPayload(normalized)) return { director: normalized, hasDirector: true, fallback: null, hasFallback: false, lastError: null };
          if (!hasFallback) { fallback = normalized; hasFallback = true; }
        } catch (error) { lastError = error; }
      }
    }
  }
  return { director: null, hasDirector: false, fallback, hasFallback, lastError };
}

function parseModelResponse(content: string): any {
  let text = content.trim();
  const fence = text.match(/^```(?:json|yaml)?\s*([\s\S]*?)\s*```$/);
  if (fence) text = fence[1].trim();
  text = 去信封(text);
  const candidates = sliceBalancedCandidates(text);
  let lastError: unknown = null;
  let firstFallback: { value: any } | null = null;
  const tryRun = (list: string[]) => {
    if (!list.length) return null;
    const r = tryParseCandidates(list);
    if (r.hasDirector) return r.director;
    if (!firstFallback && r.hasFallback) firstFallback = { value: r.fallback };
    lastError = r.lastError ?? lastError;
    return null;
  };
  const direct = tryRun(candidates);
  if (direct) return direct;
  const repaired = repairStructuralSlips(text);
  if (repaired !== text) {
    const fixed = tryRun(sliceBalancedCandidates(repaired));
    if (fixed) return fixed;
  }
  if (firstFallback) return (firstFallback as { value: any }).value;
  if (!candidates.length) {
    throw Error(`AI 没有返回 JSON 对象(只输出了文字/推理内容, 或大括号不配平被截断)。\n原始内容(共 ${content.length} 字): ${content.slice(0, 300)}${content.length > 300 ? '……' : ''}\n${括号诊断(content)}`);
  }
  throw Error(`AI 返回的 JSON 不完整或格式错误(已自动重试, 多次失败请调大「最大输出Token」或检查模型)。解析错误: ${lastError instanceof Error ? lastError.message : String(lastError)}\n原始内容(共 ${content.length} 字): ${content.slice(0, 400)}${content.length > 400 ? '……' : ''}`, { cause: lastError });
}

export type 解析结果 = { 成功: true; 载荷: any } | { 成功: false; 原因: string; 截断: boolean };

export function 解析导演载荷(原始文本: string): 解析结果 {
  try { return { 成功: true, 载荷: parseModelResponse(原始文本) }; }
  catch (error) { return { 成功: false, 原因: error instanceof Error ? error.message : String(error), 截断: 字符计数(原始文本, /\{/g) > 字符计数(原始文本, /\}/g) }; }
}
