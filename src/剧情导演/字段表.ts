import type { 节拍, 证据引用, 命运状态, 冲突, 冲突阶段, 导演账本, 势位与威望 } from './schema';
import { 冲突阶段列表, 伏笔状态列表, 伏笔跨度列表, 章回进度列表, 节拍列表, 弧线阶段列表, 命运状态列表, 未结束伏笔状态 } from './schema';
import _ from 'lodash';

export type 字段属性 = '结构' | '内容';
export type 字段形状 = '文本' | '数字' | '文本数组' | '证据数组' | '对象' | '命运状态';
export interface 字段定义 { 键: string; 属性: 字段属性; 枚举?: readonly string[]; 兜底?: string; 归一?: (文本: string) => string; 数值?: boolean; 形状?: 字段形状; }
export interface 账本层定义 { 名: string; 容量: number; 名称键: string; 字段: 字段定义[]; 终态: (条目: Record<string, any>) => boolean; }

const 数 = (键: string): 字段定义 => ({ 键, 属性: '结构', 数值: true, 形状: '数字' });
const 构 = (键: string, 形状?: 字段形状): 字段定义 => (形状 ? { 键, 属性: '结构', 形状 } : { 键, 属性: '结构' });
const 容 = (键: string, 形状?: 字段形状): 字段定义 => (形状 ? { 键, 属性: '内容', 形状 } : { 键, 属性: '内容' });
const 举 = (键: string, 枚举: readonly string[], 兜底: string, 扩展?: Partial<字段定义>): 字段定义 => ({ 键, 属性: '结构', 枚举, 兜底, ...扩展 });

export function 归一弧线阶段(文本: string): string {
  const 值 = String(文本 ?? '').trim();
  if (!值) return '';
  if (!/未|没|尚未|还没|无法/.test(值) && !/接近|快要|即将|将要|开始|正在|中$|趋势|方向|为止/.test(值) && /闭环|完结|完成|终结|收束|结束|达成|圆满|功成/.test(值)) return '闭环';
  if (/蜕变|成长|重生|觉醒/.test(值)) return '蜕变';
  if (/抉择|选择|决断|决心/.test(值)) return '抉择';
  if (/挣扎|动摇|痛苦|冲突|抗争/.test(值)) return '挣扎';
  if (/裂缝|裂痕|裂隙|初现/.test(值)) return '裂缝';
  return '初始';
}

const 章回层: 账本层定义 = {
  名: '章回', 容量: 1, 名称键: '', 终态: 条目 => 条目.进度 === '已完结',
  字段: [数('章号'), 构('主题'), 容('计划高潮'), 举('进度', 章回进度列表, '铺垫'), 容('幕纲', '文本数组'), 数('当前幕号'), 数('起始场'), 数('收束起始场'), 容('中点', '对象'), 容('契约', '对象')],
};

const 伏笔层: 账本层定义 = {
  名: '伏笔', 容量: 8, 名称键: '', 终态: 条目 => 条目.状态 === '已引爆' || 条目.状态 === '已消亡',
  字段: [
    数('编号'), 容('内容'), 数('埋设层'), 数('埋设章'), 举('状态', 伏笔状态列表, '埋下'), 构('回收窗口'), 构('关联冲突'),
    容('公开线头'), 容('幕后真相'), 容('真相修订原因', '文本数组'), 容('埋设证据', '证据数组'), 容('中间回响', '证据数组'), 容('兑现证据', '证据数组'),
    构('知情角色', '文本数组'), 构('关联角色', '文本数组'), 构('目标窗口', '对象'), 容('兑现条件', '文本数组'), 容('候选兑现', '文本数组'),
    容('消亡原因'), 数('最后推进章'), 数('最近催办章'), 容('延期原因'), 数('延期到章'), 容('兑现尝试', '对象'), 容('误导说明'),
    容('误导证据', '证据数组'), 构('书纲ID'), 举('跨度', 伏笔跨度列表, '中'), 数('埋设场'), 数('最后回响场'),
  ],
};

const 冲突层: 账本层定义 = {
  名: '冲突', 容量: 4, 名称键: '名', 终态: 条目 => 条目.阶段 === '已收档',
  字段: [构('名'), 构('对立面'), 容('赌注'), 数('强度'), 举('阶段', 冲突阶段列表, '铺垫'), 容('下一步'), 数('顶回次数'), 数('最后行动幕'), 数('最后行动天'), 构('阶段证据', '证据数组')],
};

const 弧线层: 账本层定义 = {
  名: '弧线', 容量: 5, 名称键: '角色', 终态: 条目 => 条目.阶段 === '闭环',
  字段: [构('角色'), 容('缺口'), 举('阶段', 弧线阶段列表, '初始', { 归一: 归一弧线阶段 }), 容('下一步契机'), 构('阶段证据', '证据数组')],
};

const 命运层: 账本层定义 = {
  名: '角色命运', 容量: Number.MAX_SAFE_INTEGER, 名称键: '角色ID', 终态: () => false,
  字段: [
    构('角色ID'), 构('定位'), 举('状态', 命运状态列表, '活跃', { 形状: '命运状态' }), 容('状态证据', '证据数组'), 容('状态历史', '对象'),
    容('独立目标', '文本数组'), 容('当前关系', '对象'), 容('永久后果', '文本数组'), 容('持久后果', '对象'), 构('位置'), 数('最后推进幕'),
    数('登场场数'), 容('立场裂缝', '对象'), 容('承诺与债务', '文本数组'), 容('已知事实引用', '文本数组'), 容('未竟计划', '文本数组'), 容('最后变化', '对象'), 数('最后变化楼层'),
  ],
};

export const 层表: Record<'章回' | '伏笔' | '冲突' | '弧线' | '角色命运', 账本层定义> = { 章回: 章回层, 伏笔: 伏笔层, 冲突: 冲突层, 弧线: 弧线层, 角色命运: 命运层 };
export const 取层 = (名: keyof typeof 层表): 账本层定义 => 层表[名];
export const 是终态 = { 章回: 层表.章回.终态, 伏笔: 层表.伏笔.终态, 冲突: 层表.冲突.终态, 弧线: 层表.弧线.终态 } as const;
export const 伏笔上限 = 伏笔层.容量;
export const 冲突上限 = 冲突层.容量;
export const 弧线上限 = 弧线层.容量;
export const 是未结束伏笔 = (条目: Record<string, any>): boolean => 未结束伏笔状态.includes(条目?.状态);

export function 规范化证据(raw: any): 证据引用 | null {
  if (!raw || typeof raw !== 'object') return null;
  const 引用 = String(raw.记忆引用 ?? '').trim().toUpperCase(), 摘要 = String(raw.公开摘要 ?? '');
  if (!引用 && !摘要) return null;
  return {
    记忆引用: 引用, 楼层: Number.isFinite(Number(raw.楼层)) ? Number(raw.楼层) : 0, 公开摘要: 摘要,
    定位: raw.定位 === '已核' || raw.定位 === '待核' ? raw.定位 : '待核',
    ...(raw.书名 !== undefined ? { 书名: String(raw.书名 ?? '') } : {}),
    ...(raw.条目名 !== undefined ? { 条目名: String(raw.条目名 ?? '') } : {}),
    ...(raw.待核原因 !== undefined ? { 待核原因: String(raw.待核原因 ?? '') } : {}),
  };
}

export const 规范化证据数组 = (raw: any): 证据引用[] => (Array.isArray(raw) ? raw.map(规范化证据).filter((项): 项 is 证据引用 => 项 !== null) : []);

export function 是保护角色(角色ID: string, 保护名单: string[]): boolean {
  const ID = String(角色ID ?? '').trim();
  if (!ID) return false;
  return 保护名单.some(原名 => {
    const 名 = String(原名 ?? '').trim();
    return !!名 && (名 === ID || (ID.startsWith(名) && /^[\s(（[【<《·・/|｜,，、:：-]/.test(ID.substring(名.length))));
  });
}

export function 文本提到保护角色(文本: string, 保护名单: string[]): string | null {
  const 内容 = String(文本 ?? '');
  for (const 原名 of 保护名单) { const 名 = String(原名 ?? '').trim(); if (名.length >= 2 && 内容.includes(名)) return 名; }
  return null;
}

export const 对手行动间隔幕 = 5;
export const 会出手的阶段: 冲突阶段[] = ['升级', '僵持', '决战'];
export const 收束预算场 = 8;
const 威慑停用词 = new Set(['底层', '低层', '低层级', '底层势力', '低层级势力', '外围势力', '基层势力', '普通', '一般', '常规', '人员', '人物', '势力', '对象', '对手', '角色', '所有', '一切', '各种', '各类', '其他', '其余', '之流', '手下', '下属', '分子', '群体', '组织', '部门', '机构']);

export function 提取威慑关键词(文本: string): string[] {
  const out: string[] = [];
  for (const 粗 of String(文本 ?? '').trim().split(/[、，,；;。/|\s及与和等或（）()「」【】]+/)) {
    const 词 = 粗.replace(/^(普通|一般|底层|低层|低层级|外围|基层|各类|各种)/, '').replace(/(等|之流|势力|人员|人物)$/, '').trim();
    if (词.length < 2 || 威慑停用词.has(词)) continue;
    out.push(词);
    if (词.length >= 4) { const 尾 = 词.substring(词.length - 2); if (!威慑停用词.has(尾)) out.push(尾); }
  }
  return [...new Set(out)];
}

function 命中有效势位威慑(条: 冲突, 势位列: 势位与威望[] | undefined): boolean {
  const 有效 = (势位列 ?? []).filter(项 => 项 && 项.状态 !== '失效');
  const 目标文本 = `${String(条.名 ?? '').trim()} ${String(条.对立面 ?? '').trim()}`.trim();
  return 有效.length > 0 && !!目标文本 && 有效.some(项 => 提取威慑关键词(项.威慑对象).some(词 => 目标文本.includes(词)));
}

export function 该催对手行动(条: 冲突, 账本: Pick<导演账本, '伏笔'> & Partial<Pick<导演账本, '势位与威望'>>, 当前幕: number): boolean {
  if (!条 || 条.阶段 === '已收档' || !会出手的阶段.includes(条.阶段) || 当前幕 - (Number(条.最后行动幕) || 0) < 对手行动间隔幕) return false;
  const 强度 = Number(条.强度) || 0, 名 = String(条.名 ?? '').trim();
  if (条.阶段 === '决战' || (账本.伏笔 ?? []).some(项 => !是终态.伏笔(项) && String(项.关联冲突 ?? '').trim() === 名)) return true;
  return 强度 > 3 && !(强度 <= 5 && 命中有效势位威慑(条, 账本.势位与威望));
}

export function 取该出手的对手(账本: 导演账本, 当前幕: number): 冲突 | null {
  const 逾期 = (条: 冲突) => 当前幕 - (Number(条.最后行动幕) || 0);
  const 候选 = (账本.冲突 ?? []).filter(条 => 该催对手行动(条, 账本, 当前幕));
  return 候选.length ? [...候选].sort((a, b) => 逾期(b) - 逾期(a) || String(a.名 ?? '').localeCompare(String(b.名 ?? '')))[0] : null;
}

function 文本项转串(项: any): string {
  if (项 === undefined || 项 === null) return '';
  if (typeof 项 !== 'object') { const 文 = String(项).trim(); return 文 === '[object Object]' ? '' : 文; }
  if (Array.isArray(项)) return '';
  const 对象 = String(项.对方ID ?? 项.对象 ?? 项.角色 ?? 项.谁 ?? '').trim();
  const 主文 = String(项.内容 ?? 项.事项 ?? 项.说明 ?? 项.标题 ?? 项.名 ?? '').trim();
  if (主文) return 对象 ? `${对象}：${主文}` : 主文;
  return Object.values(项).filter(v => typeof v === 'string' || typeof v === 'number').map(v => String(v).trim()).filter(v => v && v !== '[object Object]').join('：');
}

const 规范化文本数组 = (raw: any): string[] => (raw === undefined || raw === null || raw === '' ? [] : [...new Set((Array.isArray(raw) ? raw : [raw]).map(文本项转串).filter(Boolean))]);

function 规范化对象(raw: any): any {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, any> = {};
  for (const [键, 值] of Object.entries(raw)) {
    if (值 === undefined || 值 === null) continue;
    out[键] = Array.isArray(值)
      ? 值.map(x => (x === null || x === undefined ? null : typeof x === 'object' ? 规范化对象(x) : typeof x === 'number' || typeof x === 'boolean' ? x : String(x))).filter(x => x !== null)
      : typeof 值 === 'object' ? 规范化对象(值) : typeof 值 === 'number' || typeof 值 === 'boolean' ? 值 : String(值);
  }
  return Object.keys(out).length ? out : null;
}
const 规范化对象数组 = (raw: any): any[] => (Array.isArray(raw) ? raw.map(规范化对象).filter(Boolean) : []);

export function 规范化条目<T extends Record<string, any>>(定义: 账本层定义, raw: Record<string, any>, 旧?: Record<string, any>, 沿用出参?: string[]): T {
  const out: Record<string, any> = {};
  for (const 字段 of 定义.字段) {
    const 有键 = !!raw && typeof raw === 'object' && Object.prototype.hasOwnProperty.call(raw, 字段.键);
    const value = 有键 ? raw[字段.键] : undefined;
    if ((!有键 || value === undefined || (!!字段.枚举 && (value === '' || value === null))) && 旧 && 旧[字段.键] !== undefined) {
      const 旧值 = 旧[字段.键];
      out[字段.键] = 旧值;
      if (沿用出参 && (Array.isArray(旧值) ? 旧值.length > 0 : typeof 旧值 === 'object' ? 旧值 !== null : String(旧值 ?? '').trim() !== '')) 沿用出参.push(字段.键);
      continue;
    }
    if (字段.形状 === '数字' || 字段.数值) { const n = Number(value); out[字段.键] = Number.isFinite(n) ? n : 0; continue; }
    if (字段.形状 === '证据数组') { out[字段.键] = 规范化证据数组(value); continue; }
    if (字段.形状 === '文本数组') { out[字段.键] = 规范化文本数组(value); continue; }
    if (字段.形状 === '对象') { out[字段.键] = Array.isArray(value) ? 规范化对象数组(value) : 规范化对象(value); continue; }
    const text = 字段.属性 === '结构' ? String(value ?? '').trim() : String(value ?? '');
    if (字段.枚举) {
      const 归一后 = 字段.枚举.includes(text) ? text : 字段.归一 ? 字段.归一(text) : '';
      out[字段.键] = 字段.枚举.includes(归一后) ? 归一后 : (字段.兜底 ?? 字段.枚举[0]);
    } else out[字段.键] = text;
  }
  return out as T;
}

export interface 归档结果<T> { 活跃: T[]; 归档: T[]; 超出工作集: T[]; }

export function 归档终态<T extends Record<string, any>>(列表: T[], 定义: 账本层定义): 归档结果<T> {
  const 活跃: T[] = [], 归档: T[] = [];
  for (const 条目 of 列表) (定义.终态(条目) ? 归档 : 活跃).push(条目);
  return { 活跃, 归档, 超出工作集: [] };
}

export const 节拍枚举: 节拍[] = 节拍列表;
export const 张力增量: Record<节拍, number> = { 受挫: 2, 小胜: -1, 阴影: 1, 反转: 3, 兑现伏笔: 2, 高潮: 4, 余波: -3, 日常: 0 };
export const 高张力节拍: 节拍[] = ['受挫', '反转', '兑现伏笔', '高潮'];
export const 低张力节拍: 节拍[] = ['小胜', '阴影', '余波'];
export const 中性节拍: 节拍[] = ['日常'];
export const 命运权重: Record<命运状态, number> = { 死亡: 0, 失踪: 1, 离开: 2, 受伤: 3, 活跃: 4 };

export function 折算张力(上轮: number, 节拍: 节拍, 校正?: number | null): number {
  const base = (Number.isFinite(上轮) ? 上轮 : 0) + (张力增量[节拍] ?? 0);
  const adj = typeof 校正 === 'number' && Number.isFinite(校正) ? (校正 - base) * 0.3 : 0;
  return _.clamp(Math.round(base + adj), 0, 10);
}

export function 是生活幕(账本: 导演账本 | null | undefined): boolean {
  const 幕纲 = 账本?.章回?.幕纲 ?? [];
  if (!幕纲.length) return false;
  return /类型\s*[:：]\s*生活/.test(幕纲[Math.min(Math.max(1, Number(账本?.章回?.当前幕号) || 1), 幕纲.length) - 1] ?? '');
}

export const 要留白 = (账本: 导演账本 | null | undefined, 导演节拍?: string | null): boolean =>
  是生活幕(账本) || String(导演节拍 ?? '').trim() === '日常';
