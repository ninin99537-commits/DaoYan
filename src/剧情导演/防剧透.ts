// 剧情导演 · 防剧透(纯显示层): 折叠 = "默认盖住 + 点一下临时揭开", **绝不是"删掉数据"**。
//
// 用户抱怨(2026-10-07): 「伏笔账看不到内容, 不能弄个设置吗?」 —— v1.1 只有一个一刀切开关,
// 想确认某一条就得把整本摊开, 反而更剧透。规格 A 的修法:
//   ① 拆两键(`防剧透伏笔` / `防剧透章回`, 各自独立);
//   ② **整行可点**, 点一下只揭开**被点的那一条**, 再点收回;
//   ③ 展开态**只在内存**(切页签/刷新/换聊天回到折叠) —— 防剧透仍是默认行为。
// 零截断红线: 这里的判断**只决定渲染哪段文案**; 账本数据与发往引擎的内容一条都不许少。
// 规格: docs/剧情导演-防剧透与手动结算-规格-v1.md §二
import type { 伏笔状态 } from './schema';

export interface 防剧透开关 {
  防剧透伏笔: boolean;
  防剧透章回: boolean;
}

/** 已引爆的伏笔本身就是结局揭晓, 没什么可防的(与 v1.1 行为一致) */
export function 伏笔受管(开关: 防剧透开关, 状态: 伏笔状态 | string): boolean {
  return 开关.防剧透伏笔 && 状态 !== '已引爆';
}

/** 没有"计划高潮"文本就没有可泄的内容 —— 不给它挂一个点了没反应的假按钮 */
export function 章回受管(开关: 防剧透开关, 计划高潮: string | null | undefined): boolean {
  return 开关.防剧透章回 && String(计划高潮 ?? '').trim() !== '';
}

/** 立场裂缝受管：开着「防剧透伏笔」且尚未「已倒戈」「已化解」时默认折叠（避免玩家看人物卡直接被剧透谁要背叛） */
export function 裂缝受管(开关: 防剧透开关, 阶段: string | null | undefined): boolean {
  return 开关.防剧透伏笔 && 阶段 !== '已倒戈' && 阶段 !== '已化解';
}

/** 暗钟受管：开着「防剧透伏笔」且是进行中的暗钟时默认折叠（明钟主角本来就知道，不折叠） */
export function 暗钟受管(开关: 防剧透开关, 可见性: string | null | undefined, 状态: string | null | undefined): boolean {
  return 开关.防剧透伏笔 && 可见性 === '暗钟' && 状态 === '进行中';
}

/** 认知错位的真相偏差受管：未揭穿且真相偏差非空时默认折叠 */
export function 错位受管(开关: 防剧透开关, 状态: string | null | undefined, 真相偏差?: string | null): boolean {
  return 开关.防剧透伏笔 && 状态 !== '已揭穿' && String(真相偏差 ?? '').trim() !== '';
}

/** 因果债的反噬方向受管：潜伏期且反噬方向非空时默认折叠 */
export function 因果债受管(开关: 防剧透开关, 状态: string | null | undefined, 反噬方向?: string | null): boolean {
  return 开关.防剧透伏笔 && 状态 === '潜伏' && String(反噬方向 ?? '').trim() !== '';
}

/** 诱惑交易的隐性代价受管：代价发作/已赎清/已拒绝前默认折叠 */
export function 诱惑受管(开关: 防剧透开关, 状态: string | null | undefined, 隐性代价?: string | null): boolean {
  return 开关.防剧透伏笔 && (状态 === '摆出' || 状态 === '已饮鸩') && String(隐性代价 ?? '').trim() !== '';
}

/** 酝酿中的两难困境受管：尚未摊牌前，逼迫来源与 A/B 选项默认折叠，避免剧透导演伏案 */
export function 两难受管(开关: 防剧透开关, 状态: string | null | undefined): boolean {
  return 开关.防剧透伏笔 && 状态 === '酝酿';
}

/** 早期隐秘暴露的下一步试探受管：无察觉/起疑阶段导演预设的试探动作默认折叠 */
export function 试探受管(开关: 防剧透开关, 阶段: string | null | undefined, 下一步试探?: string | null): boolean {
  return 开关.防剧透伏笔 && (阶段 === '无察觉' || 阶段 === '起疑') && String(下一步试探 ?? '').trim() !== '';
}

/** 揭开状态按"哪一条"记: 伏笔按编号, 章回计划只有一条, 裂缝按角色ID, 暗钟/因果债/诱惑/两难按名字, 错位/试探按复合键 */
export const 伏笔键 = (编号: number): string => `伏#${编号}`;
export const 章回键 = '章回#计划高潮';
export const 裂缝键 = (角色ID: string): string => `裂#${角色ID}`;
export const 暗钟键 = (名: string): string => `钟#${名}`;
export const 错位键 = (谁: string, 事项: string): string => `错#${谁}::${事项}`;
export const 因果债键 = (名: string): string => `债#${名}`;
export const 诱惑键 = (名: string): string => `诱#${名}`;
export const 两难键 = (名: string): string => `难#${名}`;
export const 试探键 = (隐秘事项: string, 怀疑者: string): string => `探#${怀疑者}::${隐秘事项}`;

/** 折叠中 = 受防剧透管 且 还没被点开 */
export function 折叠中(受管: boolean, 已揭开: Set<string>, 键: string): boolean {
  return 受管 && !已揭开.has(键);
}

/**
 * 点一下: **只**切换这一条。返回新集合(调用方整个替换, 好让 Vue 感知变化),
 * 并且**不落盘** —— 这是"临时揭示"的全部生命周期。
 */
export function 切换揭开(已揭开: Set<string>, 键: string): Set<string> {
  const 下一个 = new Set(已揭开);
  if (下一个.has(键)) 下一个.delete(键);
  else 下一个.add(键);
  return 下一个;
}

export function 折叠文案(哪种: '伏笔' | '章回' | '裂缝' | '暗钟' | '错位' | '因果债' | '诱惑' | '两难' | '试探'): string {
  if (哪种 === '伏笔') return '（防剧透已折叠内容）';
  if (哪种 === '裂缝') return '（防剧透已折叠立场裂缝与倒戈条件）';
  if (哪种 === '暗钟') return '（暗钟：防剧透已折叠归零后果与截止时间）';
  if (哪种 === '错位') return '（防剧透已折叠真相偏差）';
  if (哪种 === '因果债') return '（防剧透已折叠反噬方向）';
  if (哪种 === '诱惑') return '（防剧透已折叠隐性代价）';
  if (哪种 === '两难') return '（酝酿中：防剧透已折叠逼迫来源与两难选项）';
  if (哪种 === '试探') return '（防剧透已折叠下一步试探计划）';
  return '（防剧透已折叠）';
}

/** title 提示: 说清"这是临时的、不写盘"(用户最容易担心的是"我点开会不会被记住/剧透给别人") */
export function 揭开提示(当前折叠: boolean): string {
  return 当前折叠 ? '点击临时揭示（不写盘，切页签或刷新即收回）' : '点击收回（防剧透是默认行为）';
}
