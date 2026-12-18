import type { 导演账本 } from './schema';
import { 规范化书纲覆盖, type 书纲覆盖 } from './书纲';
import { 读玩家纸条, 规范化玩家纸条, type 玩家纸条 } from './运行状态';
import { 快照载荷, sanitizeSnapshot } from './账本迁移';

export const 备份格式标识 = '剧情导演-账本备份-v1';

export interface 账本备份封套 { 格式: string; 导出时间: string; 账本: Record<string, any>; 书纲覆盖?: 书纲覆盖; 玩家纸条?: 玩家纸条; }

export type 导入账本结果 =
  | { 成功: true; 账本: 导演账本; 书纲覆盖: 书纲覆盖 | null; 玩家纸条?: 玩家纸条 | null; 说明: string }
  | { 成功: false; 原因: string };

const 是对象 = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const 特征键 = ['章回', '伏笔', '冲突', '弧线', '角色命运', '张力', '已分析轮数'];

export function 导出账本备份文本(账本: 导演账本, 书纲覆盖?: 书纲覆盖 | null, 纸条?: 玩家纸条 | null): string {
  const 当前纸条 = 规范化玩家纸条(纸条 ?? 读玩家纸条());
  const 封套: 账本备份封套 = {
    格式: 备份格式标识,
    导出时间: new Date().toISOString(),
    账本: 快照载荷(账本),
    ...(书纲覆盖 ? { 书纲覆盖: 规范化书纲覆盖(书纲覆盖) } : {}),
    ...(当前纸条.内容 || 当前纸条.暂缓轮数 > 0 ? { 玩家纸条: 当前纸条 } : {}),
  };
  return JSON.stringify(封套, null, 2);
}

export function 解析账本备份文本(rawText: string): 导入账本结果 {
  const 文本 = String(rawText ?? '').trim();
  if (!文本) return { 成功: false, 原因: '导入内容为空' };
  let parsed: any;
  try { parsed = JSON.parse(文本); } catch (error) {
    return { 成功: false, 原因: `不是合法的 JSON（${error instanceof Error ? error.message : String(error)}）` };
  }
  if (!是对象(parsed)) return { 成功: false, 原因: '导入内容必须是 JSON 对象' };

  let 源账本: Record<string, any>;
  let 覆盖: 书纲覆盖 | null = null;
  let 纸条: 玩家纸条 | null = null;
  if (parsed.格式 === 备份格式标识 && 是对象(parsed.账本)) {
    源账本 = parsed.账本;
    if (parsed.书纲覆盖 && typeof parsed.书纲覆盖 === 'object') 覆盖 = 规范化书纲覆盖(parsed.书纲覆盖);
    if (parsed.玩家纸条 && typeof parsed.玩家纸条 === 'object') 纸条 = 规范化玩家纸条(parsed.玩家纸条);
  } else if (特征键.some(k => k in parsed)) {
    源账本 = parsed;
  } else {
    return { 成功: false, 原因: '对象里没有剧情导演账本的特征字段（章回/伏笔/冲突/角色命运等）' };
  }

  const 账本 = sanitizeSnapshot(源账本);
  const 摘要 = [账本.章回 ? `第 ${账本.章回.章号} 章` : '无章回', `伏笔 ${账本.伏笔.length}`, `冲突 ${账本.冲突.length}`, `命运 ${账本.角色命运.length}`].join(' · ');
  return { 成功: true, 账本, 书纲覆盖: 覆盖, ...(纸条 ? { 玩家纸条: 纸条 } : {}), 说明: `已导入账本（${摘要}）` };
}
