// 剧情导演 · 可观测摘要（纯函数：结论归 [代码]，自述/意图归 [导演]）
import type { 核验结果 } from './引擎规则';

export const 意图摘要上限 = 120;
export const 核验文本上限 = 200;

export function 截断核验文本(原文: string | null | undefined): string {
  const 文 = String(原文 ?? '').trim();
  if (!文) return '';
  return 文.length <= 核验文本上限 ? 文 : `${文.slice(0, 核验文本上限)}…（共 ${文.length} 字）`;
}

export function 渲染核验结论(核验: 核验结果 | null | undefined): string {
  if (!核验) return '核验：(本轮没有核验对象)';
  const 段: string[] = [核验.已执行 ? '已执行' : 核验.核验来源 === '缺省' ? '未执行（模型没说）' : '未执行'];
  if (核验.被改变) 段.push('被改变（玩家改变了这条必演）');
  const 顶回 = String(核验.顶回冲突 ?? '').trim();
  if (顶回) 段.push(`顶回「${顶回}」`);
  const 来源 = 核验.核验来源 === '证据' ? '证据' : 核验.核验来源 === '缺省' ? '缺省' : '模型';
  段.push(`来源=${来源}`);
  const 证据 = 截断核验文本(核验.被阻止证据);
  if (证据) 段.push(`附证据「${证据}」`);
  return `核验：${段.join(' · ')}`;
}

export function 渲染核验说明(核验: 核验结果 | null | undefined): string {
  const 说明 = 截断核验文本(核验?.说明);
  return 说明 ? `说明：${说明}` : '';
}

export function 渲染本幕意图(硬性要求: string | null | undefined): string {
  const 原文 = String(硬性要求 ?? '').trim();
  if (!原文) return '';
  const 用句 = 原文.split(/[。\n\r；;]/)[0].trim() || 原文;
  return 用句.length <= 意图摘要上限 ? `本幕意图：${用句}` : `本幕意图：${用句.slice(0, 意图摘要上限)}…（共 ${用句.length} 字）`;
}
