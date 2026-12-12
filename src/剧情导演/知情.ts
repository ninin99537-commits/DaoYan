// 剧情导演 · 角色知识边界（材料层）
import type { 导演账本 } from './schema';
import { 是未结束伏笔 } from './字段表';

export type 不知情表 = Map<string, string[]>;

const 角色主干名 = (名: string) => String(名 ?? '').replace(/[（(][^）)]*[）)]/g, '').trim();

function 同名角色(a: string, b: string): boolean {
  const x = String(a ?? '').trim();
  const y = String(b ?? '').trim();
  if (!x || !y) return false;
  if (x === y) return true;
  const gx = 角色主干名(x);
  const gy = 角色主干名(y);
  return !!gx && !!gy && (gx === gy || gx === y || gy === x);
}

function 追加不知情(表: 不知情表, 角色: string, 句子: string) {
  const 人 = String(角色 ?? '').trim();
  const 句 = String(句子 ?? '').trim();
  if (!人 || !句) return;
  const 已有 = 表.get(人);
  if (!已有) 表.set(人, [句]);
  else if (!已有.includes(句)) 已有.push(句);
}

export function 构建账本不知情表(账本: Pick<导演账本, '读者领先' | '伏笔' | '角色命运'>): 不知情表 {
  const 表: 不知情表 = new Map();
  for (const 项 of 账本.读者领先 ?? []) {
    const 事项 = String(项?.事项 ?? '').trim();
    if (!事项) continue;
    for (const 谁 of 项?.哪些角色还不知道 ?? []) 追加不知情(表, 谁, `不知道「${事项}」`);
  }
  for (const 条 of 账本.伏笔 ?? []) {
    if (!是未结束伏笔(条) || !String(条?.幕后真相 ?? '').trim()) continue;
    const 标 = String(条?.公开线头 || 条?.内容 || '').trim();
    const 知情 = (条?.知情角色 ?? []).map(x => String(x ?? '').trim()).filter(Boolean);
    for (const 谁 of 条?.关联角色 ?? []) {
      const 人 = String(谁 ?? '').trim();
      if (人 && !知情.some(已 => 同名角色(已, 人))) {
        追加不知情(表, 人, `不知道伏笔#${条.编号}${标 ? `「${标}」` : ''}的幕后真相`);
      }
    }
  }
  return 表;
}

export function 合并不知情表(主表: 不知情表, 辅表?: 不知情表): 不知情表 {
  const 合并: 不知情表 = new Map();
  for (const [人, 句们] of 主表) {
    for (const 句 of 句们) 追加不知情(合并, 人, 句);
  }
  if (辅表) {
    for (const [人, 句们] of 辅表) {
      const 目标键 = 合并.has(人) ? 人 : ([...合并.keys()].find(已有键 => 同名角色(已有键, 人)) ?? 人);
      for (const 句 of 句们) 追加不知情(合并, 目标键, 句);
    }
  }
  return 合并;
}

export function 解析不知情(信息边界: string): 不知情表 {
  const 表: 不知情表 = new Map();
  for (const 行 of String(信息边界 ?? '').split('\n')) {
    const 匹配 = 行.match(/^【([^】]{1,24})】\s*(.+)$/);
    if (!匹配) continue;
    const 角色 = 匹配[1].trim();
    const 句们 = 匹配[2].split(/[，,。；;]/).map(句 => 句.trim()).filter(句 => 句.length >= 3);
    if (!句们.length) continue;
    const 已有 = 表.get(角色);
    if (已有) 已有.push(...句们);
    else 表.set(角色, 句们);
  }
  return 表;
}

export function 取不知情说法(表: 不知情表 | undefined, 角色ID: string): string[] {
  if (!表) return [];
  const 人 = String(角色ID ?? '').trim();
  if (!人) return [];
  const 直 = 表.get(人);
  if (直) return 直;
  for (const [键, 值] of 表) {
    if (同名角色(键, 人)) return 值;
  }
  return [];
}

export function 渲染证据来源(
  账本: Pick<导演账本, '角色命运' | '伏笔' | '读者领先'>,
  已召回?: Set<string>,
  有信息边界?: boolean,
): string {
  const 行: string[] = [
    '【自查"这件事他知道吗" —— 证据去哪找】',
    '按顺序找, 找到一条就够; 一条都没有 → 按「不知道」算, 不要编。',
    '1. 本轮正文(上面最近的回复): 他本人说过、做过、在场吗?',
    `2. 记忆纪要里的 AM 条目(见上文): 哪一条写着他在场或被告知 —— 引用编号最有力${
      已召回?.size ? `（本轮主 AI 已召回 ${已召回.size} 条）` : ''
    }。`,
  ];
  const 事实 = (账本.角色命运 ?? [])
    .map(人 => ({ 名: String(人.角色ID ?? '').trim(), 条: (人.已知事实引用 ?? []).filter(Boolean) }))
    .filter(项 => 项.名);
  if (事实.length > 0) {
    const 有 = 事实.filter(项 => 项.条.length > 0);
    const 空着 = 事实.filter(项 => 项.条.length === 0).map(项 => 项.名);
    const 描述 = [
      有.length > 0 ? 有.slice(0, 6).map(项 => `${项.名} ${项.条.length} 条（${项.条.slice(0, 2).join('；')}）`).join('；') : '',
      空着.length > 0 ? `${空着.slice(0, 6).join('、')} 这一栏还空着（空 = 没记下"已知事实"，不等于清白）` : '',
    ]
      .filter(Boolean)
      .join('；');
    行.push(`3. 账本里你已经记下的「角色命运.已知事实引用」: ${描述}`);
  }
  const 知情 = (账本.伏笔 ?? []).filter(条 => (条.知情角色 ?? []).length > 0).slice(0, 3);
  if (知情.length > 0) {
    行.push(`   伏笔.知情角色（谁已经知道这条线的真相）: ${知情.map(条 => `#${条.编号} ${(条.知情角色 ?? []).join('、')}`).join('；')}`);
  }
  const 领先 = (账本.读者领先 ?? []).length;
  if (领先 > 0) 行.push(`   读者领先.哪些角色还不知道: 已经标明了 ${领先} 条（逐条看上面），那上面写的人就是"不知道"`);
  行.push('   前情: 这条线当初埋下时的公开摘要 —— 里面常写着谁在场、谁听见了。');
  if (有信息边界 !== false) {
    行.push('4. <cb> 信息边界（这一轮有的话）: 直接写着谁不知道什么。有就以它为准; 没有也不能跳过前三步。');
  }
  行.push('证据要写成**能回查**的东西: AM 编号 / 第几场 / 账本里哪一栏。写「他应该知道」「这么久了肯定听说了」不算证据。');
  return 行.join('\n');
}