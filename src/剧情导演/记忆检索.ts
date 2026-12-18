import type { Host } from './host';

export const 索引条目名 = 'TavernDB-ACU-CustomExport-纪要索引';
export const 纪要标题前缀 = 'TavernDB-ACU-CustomExport-纪要-';
export const 包裹条目后缀 = '-包裹-上';
export const 包裹下条目后缀 = '-包裹-下';
export const AM正则 = /AM\d{4,}/g;

export interface 索引项 { 记忆引用: string; 时间跨度: string; 概览: string; }
export interface 详细纪要 { 记忆引用: string; 书名: string; 条目名: string; 关键词: string[]; 正文: string; 列头?: string; }
export interface 缺失引用 { 引用: string; 原因: string; }
export interface 按引用读取结果 { 已找到: 详细纪要[]; 缺失: 缺失引用[]; 重复: string[]; }
export interface 检索诊断 { 扫描书: string[]; 索引来源: string[]; 索引原文长度: number; 索引条数: number; 看过条目数: number; 歧义引用: string[]; 无关键词条目: string[]; 读取失败: { 书名: string; 原因: string }[]; }
export interface 记忆检索器 { 读当前索引(): Promise<{ 索引: 索引项[]; 诊断: 检索诊断 }>; 按引用读取(引用们: string[]): Promise<按引用读取结果 & { 诊断: 检索诊断 }>; }
export interface 检索选项 { includeGlobal?: boolean; books?: string[]; }
export interface 选证理由 { 引用: string; 理由: string; }
export interface 选证输入 { 必需: 选证理由[]; 导演申请?: string[]; 索引?: 索引项[]; }
export interface 选证结果 { 引用: string[]; 理由: Record<string, string>; 索引外申请: string[]; 重复: string[]; }

const 修剪 = (v: unknown) => String(v ?? '').trim();
const 推唯一 = (列: string[], 值: string) => { if (值 && !列.includes(值)) 列.push(值); };
export const 归一引用 = (raw: unknown): string => 修剪(raw).toUpperCase();
export const 空诊断 = (): 检索诊断 => ({ 扫描书: [], 索引来源: [], 索引原文长度: 0, 索引条数: 0, 看过条目数: 0, 歧义引用: [], 无关键词条目: [], 读取失败: [] });
const 克隆诊断 = (源: 检索诊断): 检索诊断 => ({ ...源, 扫描书: [...源.扫描书], 索引来源: [...源.索引来源], 歧义引用: [...源.歧义引用], 无关键词条目: [...源.无关键词条目], 读取失败: [...源.读取失败] });
const 条目名们 = (entry: any): string[] => { const out: string[] = []; for (const raw of [entry?.name, entry?.comment]) 推唯一(out, 修剪(raw)); return out; };
const 是分隔行 = (line: string) => { const t = 修剪(line); return t.includes('-') && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(t); };

export const 是索引条目 = (entry: any): boolean => 条目名们(entry).some(n => n === 索引条目名 || n.includes(索引条目名));
export const 是包裹条目 = (entry: any): boolean => 条目名们(entry).some(n => n.endsWith(包裹条目后缀) || n.endsWith(包裹下条目后缀));
export const 是纪要条目 = (entry: any): boolean => !是包裹条目(entry) && 条目名们(entry).some(n => n.startsWith(纪要标题前缀));

export function 取包裹列头(包裹正文: string): string {
  const lines = String(包裹正文 ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const 行 = lines[i].trim();
    if (!行.startsWith('|') || !/(时间跨度|地点|纪要|重要对白|编码索引|与今天的关系|涉及角色)/.test(行)) continue;
    const 下一行 = (lines[i + 1] ?? '').trim();
    return 是分隔行(下一行) ? `${行}\n${下一行}` : 行;
  }
  return '';
}

export function 取条目AM关键词(entry: any): string[] {
  const out: string[] = [];
  for (const key of Array.isArray(entry?.strategy?.keys) ? entry.strategy.keys : []) {
    if (typeof key === 'string') for (const hit of key.match(AM正则) ?? []) 推唯一(out, hit);
  }
  return out;
}

export function 拆表格行(line: string): string[] {
  const text = 修剪(line).replace(/^\||\|$/g, ''), cells: string[] = [];
  let buf = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && text[i + 1] === '|') { buf += '|'; i++; }
    else if (ch === '|') { cells.push(buf.trim()); buf = ''; }
    else buf += ch;
  }
  cells.push(buf.trim());
  return cells;
}

const 找列 = (表头: string[], 候选名: string[]) => 表头.findIndex(格 => { const 名 = 格.replace(/\s+/g, ''); return 候选名.some(k => 名 === k || 名.includes(k)); });

export function 解析索引表格(正文: string): 索引项[] {
  const out: 索引项[] = [];
  let 列: { 时间: number; 概览: number; 编码: number } | null = null;
  for (const line of String(正文 ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.includes('|') || 是分隔行(trimmed)) continue;
    const cells = 拆表格行(trimmed);
    if (cells.length < 2) continue;
    if (!列) {
      const 编码 = 找列(cells, ['编码索引', '编码', 'AM']), 概览 = 找列(cells, ['概览', '摘要', '简介']);
      if (编码 >= 0 && 概览 >= 0) { 列 = { 编码, 概览, 时间: 找列(cells, ['时间跨度', '时间']) }; continue; }
    }
    const 编码格 = 列 ? (cells[列.编码] ?? '') : (cells.find(cell => /AM\d{4,}/.test(cell)) ?? '');
    const 匹配 = 编码格.match(AM正则);
    if (!匹配?.length) continue;
    const 时间跨度 = 列 && 列.时间 >= 0 ? (cells[列.时间] ?? '') : '';
    const 概览 = 列 ? (cells[列.概览] ?? '') : cells.filter(cell => cell && !/AM\d{4,}/.test(cell)).join(' | ');
    for (const ref of 匹配) out.push({ 记忆引用: ref.toUpperCase(), 时间跨度, 概览 });
  }
  return out;
}

export function 候选世界书(host: Pick<Host, 'worldbook'>, includeGlobal: boolean): string[] {
  const names: string[] = [];
  try { const 绑定 = host.worldbook.boundNames(); 推唯一(names, 修剪(绑定?.primary)); for (const n of 绑定?.additional ?? []) 推唯一(names, 修剪(n)); } catch { /* ignore */ }
  try { 推唯一(names, 修剪(host.worldbook.chatName())); } catch { /* ignore */ }
  if (includeGlobal) try { for (const n of host.worldbook.globalNames()) 推唯一(names, 修剪(n)); } catch { /* ignore */ }
  return names;
}

interface 条目快照 { 条目: { 书名: string; entry: any }[]; 诊断: 检索诊断; }

async function 读全部条目(host: Pick<Host, 'worldbook'>, 选项: 检索选项): Promise<条目快照> {
  const 诊断 = 空诊断(), books = 选项.books?.length ? [...选项.books] : 候选世界书(host, !!选项.includeGlobal);
  诊断.扫描书 = [...books];
  const 条目: { 书名: string; entry: any }[] = [];
  for (const 书名 of books) {
    try {
      for (const entry of ((await host.worldbook.entries(书名)) ?? []) as any[]) if (entry && entry.disable !== true) 条目.push({ 书名, entry });
    } catch (error) { 诊断.读取失败.push({ 书名, 原因: error instanceof Error ? error.message : String(error) }); }
  }
  诊断.看过条目数 = 条目.length;
  return { 条目, 诊断 };
}

function 建引用表(快照: 条目快照): Map<string, 详细纪要[]> {
  const 表 = new Map<string, 详细纪要[]>();
  let 列头 = '';
  for (const { entry } of 快照.条目) if (是包裹条目(entry) && (列头 = 取包裹列头(String(entry?.content ?? '')))) break;
  for (const { 书名, entry } of 快照.条目) {
    if (!是纪要条目(entry)) continue;
    const 关键词 = 取条目AM关键词(entry), 条目名 = 修剪(entry?.name) || 修剪(entry?.comment);
    if (!关键词.length) { 推唯一(快照.诊断.无关键词条目, 条目名); continue; }
    for (const 原始 of 关键词) {
      const ref = 归一引用(原始);
      if (!ref) continue;
      const 纪要: 详细纪要 = { 记忆引用: ref, 书名, 条目名, 关键词: [...关键词], 正文: String(entry?.content ?? ''), ...(列头 ? { 列头 } : {}) };
      const 已有 = 表.get(ref);
      if (已有) 已有.push(纪要); else 表.set(ref, [纪要]);
    }
  }
  for (const [ref, list] of 表) if (list.length > 1) 快照.诊断.歧义引用.push(ref);
  return 表;
}

export function 建记忆检索器(host: Pick<Host, 'worldbook'>, 选项: 检索选项 = {}): 记忆检索器 {
  let 缓存: { 快照: 条目快照; 表: Map<string, 详细纪要[]> } | null = null;
  const 取缓存 = async (): Promise<{ 快照: 条目快照; 表: Map<string, 详细纪要[]> }> => {
    if (缓存) return 缓存;
    const 快照 = await 读全部条目(host, 选项);
    return (缓存 = { 快照, 表: 建引用表(快照) });
  };
  return {
    async 读当前索引() {
      const { 快照 } = await 取缓存(), 诊断 = 克隆诊断(快照.诊断);
      let 索引: 索引项[] = [], 原文长度 = 0;
      for (const { 书名, entry } of 快照.条目) {
        if (!是索引条目(entry)) continue;
        推唯一(诊断.索引来源, 书名);
        const 正文 = String(entry?.content ?? '');
        if (!原文长度 && 正文.length) 原文长度 = 正文.length;
        if (!索引.length) { const 解析 = 解析索引表格(正文); if (解析.length) 索引 = 解析; }
      }
      诊断.索引原文长度 = 原文长度; 诊断.索引条数 = 索引.length;
      return { 索引, 诊断 };
    },
    async 按引用读取(引用们: string[]) {
      const { 快照, 表 } = await 取缓存(), 诊断 = 克隆诊断(快照.诊断);
      const 已找到: 详细纪要[] = [], 缺失: 缺失引用[] = [], 重复: string[] = [], 已请求 = new Set<string>();
      for (const raw of 引用们) {
        const ref = 归一引用(raw);
        if (!ref) continue;
        if (已请求.has(ref)) { 推唯一(重复, ref); continue; }
        已请求.add(ref);
        const list = 表.get(ref);
        if (!list?.length) { 缺失.push({ 引用: ref, 原因: `世界书里没有任何条目的关键词包含 ${ref}` }); continue; }
        if (list.length > 1) 推唯一(诊断.歧义引用, ref);
        已找到.push(...list);
      }
      return { 已找到, 缺失, 重复, 诊断 };
    },
  };
}

const 是内置诊断 = (诊断: 检索诊断) => 诊断.扫描书.length > 0 && 诊断.扫描书.every(s => s === '导演内置记忆');

export function 渲染索引块(索引: 索引项[], 诊断: 检索诊断, 原文 = ''): string {
  const 内置 = 是内置诊断(诊断), 源名 = 内置 ? '内置记忆' : '记忆插件', 码名 = 内置 ? '编码索引（DM）' : 'AM';
  if (!索引.length) return `【当前记忆索引】${源名}此刻没有提供可解析的索引条目(扫描书: ${诊断.扫描书.join('、') || '无'})。`;
  const lines = [
    `【当前记忆索引】(${源名}按当前剧情动态选出的最多 250 条事件概览; 共 ${索引.length} 条, 来自「${诊断.索引来源.join('、') || '?'}」)`,
    `用途: 从中**发现**与本章相关的新联系; 已登记在账本里的 ${码名} 即使不在这张表里, 代码也会另行直接调档。`,
  ];
  if (修剪(原文)) return [...lines, `(以下为${源名}生成的索引原文, 未做任何裁剪或重排)`, String(原文)].join('\n');
  return [...lines, '| 时间跨度 | 概览 | 编码索引 |', '| --- | --- | --- |', ...索引.map(项 => `| ${项.时间跨度} | ${项.概览} | ${项.记忆引用} |`)].join('\n');
}

export function 渲染纪要块(结果: 按引用读取结果, 诊断: 检索诊断): string {
  if (!结果.已找到.length && !结果.缺失.length) return '';
  const 内置 = 是内置诊断(诊断), 存名 = 内置 ? '内置记忆' : '世界书', 码名 = 内置 ? '编码索引（DM）' : 'AM';
  const lines = [`【已调档的详细纪要】(共 ${结果.已找到.length} 条完整纪要; ${内置 ? '按编码索引（DM）直接读取' : '按 AM 关键词直接读取'}, 不依赖当前索引是否可见)`];
  for (const 纪要 of 结果.已找到) {
    lines.push('', `—— ${纪要.记忆引用} · 「${纪要.书名}」/「${纪要.条目名}」 ——`);
    if (纪要.列头) lines.push(纪要.列头);
    lines.push(纪要.正文);
  }
  if (结果.缺失.length) {
    lines.push('', `【证据缺失 · 显式报告】以下引用在${存名}里找不到对应条目。**不得凭印象补写这些事件**; 依赖它们的关键回收应降级为「证据待核」, 先安排发酵/逼近, 不要冒充已兑现:`, ...结果.缺失.map(缺 => `- ${缺.引用}: ${缺.原因}`));
  }
  const 尾注: [string[], string][] = [
    [结果.重复, `【重复申请】以下引用在同一次申请里出现了多次(只读了一次, 完整正文仍在上方): ${结果.重复.join('、')}`],
    [诊断.歧义引用, `【引用歧义】以下 ${码名} 在${存名}里命中**多条**条目, 上方已把每一条的完整正文都列出, 请按内容判断哪条才是你要的事件: ${诊断.歧义引用.join('、')}`],
    [诊断.无关键词条目, `【诊断】以下条目标题像纪要但没有 AM 关键词, 因此**没有**被当作任何引用的证据(标题数字不等于 AM): ${诊断.无关键词条目.join('、')}`],
  ];
  for (const [arr, text] of 尾注) if (arr.length) lines.push('', text);
  return lines.join('\n');
}

export function 选证(输入: 选证输入): 选证结果 {
  const 引用: string[] = [], 理由: Record<string, string> = {}, 重复: string[] = [], 索引外申请: string[] = [];
  const 索引集 = new Set((输入.索引 ?? []).map(项 => 归一引用(项.记忆引用)));
  const push = (raw: string, why: string) => {
    const ref = 归一引用(raw);
    if (!ref) return;
    if (引用.includes(ref)) {
      推唯一(重复, ref);
      if (why && !理由[ref].includes(why)) 理由[ref] = `${理由[ref]}；${why}`;
      return;
    }
    引用.push(ref); 理由[ref] = why;
  };
  for (const 项 of 输入.必需) push(项.引用, 项.理由);
  for (const raw of 输入.导演申请 ?? []) {
    const ref = 归一引用(raw);
    if (!ref) continue;
    if (输入.索引?.length && !索引集.has(ref)) 推唯一(索引外申请, ref);
    push(ref, '导演从当前索引申请补充');
  }
  return { 引用, 理由, 索引外申请, 重复 };
}
