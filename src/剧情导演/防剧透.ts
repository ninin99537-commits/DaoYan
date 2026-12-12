// 剧情导演 · 防剧透（纯显示层：默认折叠 + 临时揭开，纯内存 Set<string> 不落盘）
import type { 伏笔状态 } from './schema';

export interface 防剧透开关 {
  防剧透伏笔: boolean;
  防剧透章回: boolean;
}

const 非空 = (s: string | null | undefined): boolean => String(s ?? '').trim() !== '';

export function 伏笔受管(开关: 防剧透开关, 状态: 伏笔状态 | string): boolean {
  return 开关.防剧透伏笔 && 状态 !== '已引爆';
}
export function 章回受管(开关: 防剧透开关, 计划高潮: string | null | undefined): boolean {
  return 开关.防剧透章回 && 非空(计划高潮);
}
export function 裂缝受管(开关: 防剧透开关, 阶段: string | null | undefined): boolean {
  return 开关.防剧透伏笔 && 阶段 !== '已倒戈' && 阶段 !== '已化解';
}
export function 暗钟受管(开关: 防剧透开关, 可见性: string | null | undefined, 状态: string | null | undefined): boolean {
  return 开关.防剧透伏笔 && 可见性 === '暗钟' && 状态 === '进行中';
}
export function 错位受管(开关: 防剧透开关, 状态: string | null | undefined, 真相偏差?: string | null): boolean {
  return 开关.防剧透伏笔 && 状态 !== '已揭穿' && 非空(真相偏差);
}
export function 因果债受管(开关: 防剧透开关, 状态: string | null | undefined, 反噬方向?: string | null): boolean {
  return 开关.防剧透伏笔 && 状态 === '潜伏' && 非空(反噬方向);
}
export function 诱惑受管(开关: 防剧透开关, 状态: string | null | undefined, 隐性代价?: string | null): boolean {
  return 开关.防剧透伏笔 && (状态 === '摆出' || 状态 === '已饮鸩') && 非空(隐性代价);
}
export function 两难受管(开关: 防剧透开关, 状态: string | null | undefined): boolean {
  return 开关.防剧透伏笔 && 状态 === '酝酿';
}
export function 试探受管(开关: 防剧透开关, 阶段: string | null | undefined, 下一步试探?: string | null): boolean {
  return 开关.防剧透伏笔 && (阶段 === '无察觉' || 阶段 === '起疑') && 非空(下一步试探);
}

export const 伏笔键 = (编号: number): string => `伏#${编号}`;
export const 章回键 = '章回#计划高潮';
export const 裂缝键 = (角色ID: string): string => `裂#${角色ID}`;
export const 暗钟键 = (名: string): string => `钟#${名}`;
export const 错位键 = (谁: string, 事项: string): string => `错#${谁}::${事项}`;
export const 因果债键 = (名: string): string => `债#${名}`;
export const 诱惑键 = (名: string): string => `诱#${名}`;
export const 两难键 = (名: string): string => `难#${名}`;
export const 试探键 = (隐秘事项: string, 怀疑者: string): string => `探#${怀疑者}::${隐秘事项}`;

export function 折叠中(受管: boolean, 已揭开: Set<string>, 键: string): boolean {
  return 受管 && !已揭开.has(键);
}

export function 切换揭开(已揭开: Set<string>, 键: string): Set<string> {
  const 下一个 = new Set(已揭开);
  if (下一个.has(键)) 下一个.delete(键);
  else 下一个.add(键);
  return 下一个;
}

type 折叠类型 = '伏笔' | '章回' | '裂缝' | '暗钟' | '错位' | '因果债' | '诱惑' | '两难' | '试探';

const 折叠文案表: Record<折叠类型, string> = {
  伏笔: '（防剧透已折叠内容）',
  章回: '（防剧透已折叠）',
  裂缝: '（防剧透已折叠立场裂缝与倒戈条件）',
  暗钟: '（暗钟：防剧透已折叠归零后果与截止时间）',
  错位: '（防剧透已折叠真相偏差）',
  因果债: '（防剧透已折叠反噬方向）',
  诱惑: '（防剧透已折叠隐性代价）',
  两难: '（酝酿中：防剧透已折叠逼迫来源与两难选项）',
  试探: '（防剧透已折叠下一步试探计划）',
};

export function 折叠文案(哪种: 折叠类型): string {
  return 折叠文案表[哪种] ?? '（防剧透已折叠）';
}

export function 揭开提示(当前折叠: boolean): string {
  return 当前折叠 ? '点击临时揭示（不写盘，切页签或刷新即收回）' : '点击收回（防剧透是默认行为）';
}
