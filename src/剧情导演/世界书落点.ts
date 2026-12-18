import { useHost } from './host';
import type { 导演账本 } from './schema';
import { 串行写世界书 } from '../共用/世界书锁';

export const WORLDBOOK_ENTRY_NAME = '【剧情导演】编剧备忘';
export interface 疑似旧条目 { 书: string; 条目: string; 原因: string; }
export interface 事实层落点 { 名: string; 来源: string; }

export function is导演条目(entry: any): boolean {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.extra?.daoyan === true || String(entry.name ?? '') === WORLDBOOK_ENTRY_NAME || String(entry.comment ?? '') === WORLDBOOK_ENTRY_NAME) return true;
  const 内容 = String(entry.content ?? '').trimStart();
  return 内容.startsWith('[剧情导演 · 编剧备忘]') || 内容.startsWith('【本幕参考】');
}

const 疑似规则: [((标题: string, 内容: string) => boolean), string][] = [
  [标 => /^【导演/m.test(标), '名字/备注以【导演 开头（旧版命名）'],
  [标 => /^导演指令/m.test(标), '名字/备注以「导演指令」开头（旧版命名）'],
  [标 => /^编剧备忘/m.test(标), '名字/备注以「编剧备忘」开头（旧版命名）'],
  [标 => 标.includes('剧情导演'), '名字/备注含「剧情导演」'],
  [(_, 内) => 内.startsWith('【导演'), '内容以【导演 开头（旧版条目）'],
  [(_, 内) => 内.startsWith('【编剧备忘】'), '内容以【编剧备忘】开头（旧版条目）'],
];
const 疑似原因 = (entry: any): string => {
  const 标题 = `${String(entry?.name ?? '')}\n${String(entry?.comment ?? '')}`, 内容 = String(entry?.content ?? '').trimStart();
  return 疑似规则.find(([判]) => 判(标题, 内容))?.[1] ?? '';
};

const 非空列表字段 = ['冲突', '伏笔', '弧线', '角色命运', '两难困境', '倒计时', '认知错位', '因果债', '隐秘暴露', '诱惑交易', '局势退路', '势位与威望'] as const;
export const 有账本事实 = (data: 导演账本): boolean =>
  Boolean(data?.章回 || 非空列表字段.some(k => ((data as any)?.[k]?.length ?? 0) > 0) || String(data?.当前视角 ?? '').trim() || String(data?.续演视角 ?? '').trim());

export function 错误文本(error: unknown): string {
  if (error instanceof Error) return error.message ? `${error.name}: ${error.message}` : error.name;
  const 任意 = error as any;
  if (任意 && typeof 任意 === 'object') {
    if (typeof 任意.message === 'string' && 任意.message) return 任意.message;
    try { const 串 = JSON.stringify(任意); if (串 && 串 !== '{}') return 串; } catch { /* ignore */ }
    return `[无法序列化的对象 ${Object.prototype.toString.call(任意)}]`;
  }
  return String(error);
}

const 读可读条目 = async (名: string | null | undefined): Promise<WorldbookEntry[] | null> => {
  if (!名) return null;
  try { return await useHost().worldbook.entries(名); } catch { return null; }
};

function 收集候选世界书(含全局: boolean): Set<string> {
  const 候选 = new Set<string>();
  try { const 绑定 = useHost().worldbook.boundNames(); if (绑定?.primary) 候选.add(绑定.primary); for (const 名 of 绑定?.additional ?? []) 候选.add(名); } catch { /* ignore */ }
  try { const 聊天书 = useHost().worldbook.chatName(); if (聊天书) 候选.add(聊天书); } catch { /* ignore */ }
  if (含全局) try { for (const 名 of useHost().worldbook.globalNames() ?? []) 候选.add(名); } catch { /* ignore */ }
  return 候选;
}

export async function 解析事实层落点(选项: { 允许新建: boolean } = { 允许新建: true }): Promise<{ 落点: 事实层落点 | null; 悬空: string | null; 失败原因: string }> {
  let 悬空: string | null = null;
  let 附加: string[];
  try {
    const 绑定 = useHost().worldbook.boundNames();
    附加 = [...(绑定?.additional ?? [])];
    if (绑定?.primary) {
      if (await 读可读条目(绑定.primary)) return { 落点: { 名: 绑定.primary, 来源: '角色卡主世界书' }, 悬空: null, 失败原因: '' };
      悬空 = 绑定.primary;
    }
  } catch (error) { return { 落点: null, 悬空: null, 失败原因: `读取角色卡世界书绑定失败: ${错误文本(error)}` }; }

  const 探测过: string[] = [];
  for (const 名 of 附加) {
    try {
      const 条目们 = await 读可读条目(名);
      if (!条目们) { 探测过.push(`${名}(不可读)`); continue; }
      if (条目们.some(is导演条目)) return { 落点: { 名, 来源: '角色卡副世界书(已有条目)' }, 悬空, 失败原因: '' };
      探测过.push(`${名}(可读但无我们的条目)`);
    } catch (error) { 探测过.push(`${名}(${错误文本(error)})`); }
  }
  try {
    const 聊天书 = useHost().worldbook.chatName();
    if (聊天书) {
      if (await 读可读条目(聊天书)) return { 落点: { 名: 聊天书, 来源: '聊天世界书' }, 悬空, 失败原因: '' };
      探测过.push(`${聊天书}(不可读)`);
    }
  } catch (error) { 探测过.push(`聊天世界书探测失败(${错误文本(error)})`); }

  if (选项.允许新建) {
    try {
      const 新建 = await useHost().worldbook.getOrCreateChat(WORLDBOOK_ENTRY_NAME);
      if (新建 && (await 读可读条目(新建))) return { 落点: { 名: 新建, 来源: '聊天世界书(自动创建)' }, 悬空, 失败原因: '' };
      探测过.push('新建聊天世界书失败(返回空)');
    } catch (error) { 探测过.push(`新建聊天世界书失败(${错误文本(error)})`); }
  }
  const 头部 = 悬空 ? `角色卡主世界书「${悬空}」不可读(链接悬空/未安装)` : '角色卡没有绑定世界书';
  return { 落点: null, 悬空, 失败原因: `${头部}${探测过.length ? `；已探测: ${探测过.join(' / ')}` : ''}` };
}

export async function 清理别处的副本(保留: string): Promise<void> {
  const 候选 = 收集候选世界书(false);
  候选.delete(保留);
  for (const 名 of 候选) {
    try {
      if (!(await 读可读条目(名))?.some(is导演条目)) continue;
      await 串行写世界书(名, () => useHost().worldbook.remove(名, is导演条目));
      console.warn(保留 ? `[剧情导演] 编剧备忘落点改为「${保留}」, 已清理「${名}」里的旧副本(避免双份/陈旧)` : `[剧情导演] 已撤掉「${名}」里的编剧备忘条目`);
    } catch (error) { console.warn(`[剧情导演] 清理「${名}」里的编剧备忘副本失败: ${错误文本(error)}`); }
  }
}

async function 扫描候选条目<T>(收集: (书: string, 条: any) => T | null): Promise<T[]> {
  const 结果: T[] = [];
  for (const 名 of 收集候选世界书(true)) {
    for (const 条 of (await 读可读条目(名)) ?? []) { const 项 = 收集(名, 条); if (项) 结果.push(项); }
  }
  return 结果;
}

export const 列出导演条目 = (): Promise<{ 书: string; 条目: string }[]> =>
  扫描候选条目((书, 条) => (is导演条目(条) ? { 书, 条目: String(条?.name ?? '(无名)') } : null));

export const 列出疑似旧条目 = (): Promise<疑似旧条目[]> =>
  扫描候选条目((书, 条) => { if (is导演条目(条)) return null; const 原因 = 疑似原因(条); return 原因 ? { 书, 条目: String(条?.name ?? '(无名)'), 原因 } : null; });

export async function 清空导演条目(): Promise<{ 删掉: string[]; 疑似: 疑似旧条目[] }> {
  const 删掉: string[] = [];
  for (const 名 of 收集候选世界书(true)) {
    try {
      const 命中 = (await 读可读条目(名))?.filter(is导演条目) ?? [];
      if (!命中.length) continue;
      await 串行写世界书(名, () => useHost().worldbook.remove(名, is导演条目));
      const 本批 = 命中.map(条 => `${名}#${String(条?.name ?? '(无名)')}`);
      删掉.push(...本批);
      console.warn(`[剧情导演] 已删除世界书条目: ${本批.join('、')}`);
    } catch (error) { console.warn(`[剧情导演] 清理「${名}」的导演条目失败: ${错误文本(error)}`); }
  }
  const 疑似 = await 列出疑似旧条目();
  if (疑似.length) {
    const 前几条 = 疑似.filter((_, i) => i < 3).map(项 => `${项.书}#${项.条目}`);
    console.warn(`[剧情导演] 世界书里还有 ${疑似.length} 条**疑似旧版命名**的条目（${前几条.join('、')}${疑似.length > 3 ? ' 等' : ''}） —— 插件不再自动删除它们, 请在酒馆的世界书面板里手动清理。`);
  }
  return { 删掉, 疑似 };
}
