// 剧情导演 · 账本备份（导出 / 导入）：
// 与彼方同户型 —— 纯数据封套与校验，不直接碰 Vue，便于脱离酒馆单测。
// 导出同时带出当前账本快照与用户书纲覆盖（不含接口密钥等敏感全局设置）。
import type { 导演账本 } from './schema';
import type { 书纲覆盖 } from './书纲';
import { 规范化书纲覆盖 } from './书纲';
import { 快照载荷, sanitizeSnapshot } from './账本迁移';

export const 备份格式标识 = '剧情导演-账本备份-v1';

export interface 账本备份封套 {
  格式: string;
  导出时间: string;
  账本: Record<string, any>;
  书纲覆盖?: 书纲覆盖;
}

export function 导出账本备份文本(账本: 导演账本, 书纲覆盖?: 书纲覆盖 | null): string {
  const 封套: 账本备份封套 = {
    格式: 备份格式标识,
    导出时间: new Date().toISOString(),
    账本: 快照载荷(账本),
    ...(书纲覆盖 ? { 书纲覆盖: 规范化书纲覆盖(书纲覆盖) } : {}),
  };
  return JSON.stringify(封套, null, 2);
}

export type 导入账本结果 =
  | { 成功: true; 账本: 导演账本; 书纲覆盖: 书纲覆盖 | null; 说明: string }
  | { 成功: false; 原因: string };

/**
 * 解析并校验导入的 JSON 文本。
 * 兼容两种形状：① 带 `格式: '剧情导演-账本备份-v1'` 的封套；② 裸账本/快照对象（至少含章回/伏笔/冲突/角色命运之一）。
 * 任何不合法输入都返回 `{ 成功: false, 原因 }`，绝不改动调用方状态。
 */
export function 解析账本备份文本(rawText: string): 导入账本结果 {
  const 文本 = String(rawText ?? '').trim();
  if (!文本) return { 成功: false, 原因: '导入内容为空' };
  let parsed: any;
  try {
    parsed = JSON.parse(文本);
  } catch (error) {
    return { 成功: false, 原因: `不是合法的 JSON（${error instanceof Error ? error.message : String(error)}）` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { 成功: false, 原因: '导入内容必须是 JSON 对象' };
  }

  let 源账本: Record<string, any> | null = null;
  let 覆盖: 书纲覆盖 | null = null;

  if (parsed.格式 === 备份格式标识 && parsed.账本 && typeof parsed.账本 === 'object' && !Array.isArray(parsed.账本)) {
    源账本 = parsed.账本;
    if (parsed.书纲覆盖 && typeof parsed.书纲覆盖 === 'object') {
      覆盖 = 规范化书纲覆盖(parsed.书纲覆盖);
    }
  } else {
    const 特征键 = ['章回', '伏笔', '冲突', '弧线', '角色命运', '张力', '已分析轮数'];
    const 命中 = 特征键.some(k => k in parsed);
    if (!命中) {
      return { 成功: false, 原因: '对象里没有剧情导演账本的特征字段（章回/伏笔/冲突/角色命运等）' };
    }
    源账本 = parsed;
  }

  const 账本 = sanitizeSnapshot(源账本!);
  const 摘要 = [
    账本.章回 ? `第 ${账本.章回.章号} 章` : '无章回',
    `伏笔 ${账本.伏笔.length}`,
    `冲突 ${账本.冲突.length}`,
    `命运 ${账本.角色命运.length}`,
  ].join(' · ');
  return { 成功: true, 账本, 书纲覆盖: 覆盖, 说明: `已导入账本（${摘要}）` };
}
