// 剧情导演 · 镜头外推进：低频挑选少数关键 NPC 并复用同一次导演调用
import { 离场命运状态, type 导演账本, type 角色命运 } from './schema';
import { 取命运, 证据统计 } from './证据链';
import { 取不知情说法, 同名角色, type 不知情表 } from './知情';
import { 推导角色定位, 是过客角色 } from './账本数据';

export const 镜头外间隔幕数 = 5;
export const 单次镜头外上限 = 2;

export interface 镜头外候选 {
  角色ID: string;
  理由: string;
  独立目标: string[];
  约束: string[];
  位置?: string;
}

export interface 镜头外输入 {
  账本: 导演账本;
  当前幕: number;
  在场?: string[];
}

function 提取目标(命: 角色命运): string[] {
  return [...(命.独立目标 ?? []), ...(命.未竟计划 ?? [])].filter(x => String(x ?? '').trim() !== '');
}

export function 挑镜头外候选(输入: 镜头外输入): 镜头外候选[] {
  const { 账本, 当前幕 } = 输入;
  const 在场 = [...(输入.在场 ?? []), 账本.当前视角, 账本.续演视角].map(名 => String(名 ?? '').trim()).filter(Boolean);
  const 候选: { 项: 镜头外候选; 定位权重: number; 离场: boolean; 久: number }[] = [];
  for (const 命 of 账本.角色命运 ?? []) {
    const id = String(命.角色ID ?? '').trim();
    if (!id || 是过客角色(命, 账本) || 命.状态 === '死亡' || 在场.some(名 => 同名角色(名, id))) continue;
    const 目标 = 提取目标(命);
    if (目标.length === 0) continue;
    const 上次幕 = Number(命.最后推进幕) || 0;
    const 久 = Math.max(0, 当前幕 - 上次幕);
    if (上次幕 > 0 && 久 < 镜头外间隔幕数) continue;
    const 离场 = 离场命运状态.includes(命.状态);
    const 约束: string[] = [];
    if (离场) 约束.push(`处于「${命.状态}」: 只能在别处行动, 不能无回归事件出现在主角场景`);
    if (命.状态 === '受伤') 约束.push('带伤行动: 能力受限, 不能做需要完好的事');
    const 位置 = String(命.位置 ?? '').trim();
    if (位置) 约束.push(`当前位置: ${位置}(行动必须从这个位置出发, 不得瞬移)`);
    const 知识 = (命.已知事实引用 ?? []).length;
    if (知识 > 0) 约束.push(`只知道 ${知识} 条已记录的关键事实, 不得凭空知道主角的私下行动`);
    候选.push({
      项: {
        角色ID: id,
        理由: 离场 ? `已${命.状态}, 靠镜头外推进维持其独立行动` : '有独立目标, 镜头外自行推进',
        独立目标: 目标,
        约束,
        位置,
      },
      定位权重: 推导角色定位(命, 账本) === '核心' ? 0 : 1,
      离场,
      久,
    });
  }
  候选.sort((a, b) => a.定位权重 - b.定位权重 || (a.离场 === b.离场 ? b.久 - a.久 : a.离场 ? -1 : 1));
  return 候选.slice(0, 单次镜头外上限).map(项 => 项.项);
}

export function 渲染镜头外块(候选: 镜头外候选[], 不知情?: 不知情表): string {
  if (候选.length === 0) return '';
  const lines: string[] = [
    '【镜头外推进(少量关键 NPC, 低频)】',
    '下面这些角色不在当前场景, 但他们有自己的目标, 世界不围着主角转。请在本轮顺带推进他们的计划(不必给他们写台词, 只需更新账本里他们的目标/计划/位置状态), 并说明**这些变化之后可能怎样影响主角线**:',
  ];
  for (const 项 of 候选) {
    lines.push(`- ${项.角色ID}（${项.理由}）`);
    if (项.独立目标.length > 0) lines.push(`  自己的目标: ${项.独立目标.join('；')}`);
    for (const 约束 of 项.约束) lines.push(`  约束: ${约束}`);
    const 不知道 = 不知情 ? 取不知情说法(不知情, 项.角色ID) : [];
    if (不知道.length > 0) lines.push(`  他不知道(他自己不知道, 别让他据此行动): ${不知道.join('；')}`);
  }
  lines.push('注意: 他们的行动必须有世界内依据(能力/位置/知识/此前选择), 不得为了给主角制造麻烦而临时降智或瞬移。');
  return lines.join('\n');
}

export function 校验镜头外改动(账本: 导演账本, 角色ID: string, 新目标: string[]): string | null {
  const 命 = 取命运(账本, 角色ID);
  if (!命) return `${角色ID} 不在命运册里: 镜头外推进只针对关键 NPC`;
  if (命.状态 === '死亡') return `${角色ID} 已死亡: 不得推进其行动计划(只能记录其遗产/影响)`;
  if (命.状态 !== '活跃' && 证据统计(命.状态证据).可用 === 0) {
    return `${角色ID} 的状态「${命.状态}」没有可用证据: 先补证再推进(否则等于凭空给离场者安排行动)`;
  }
  if (新目标.length === 0) return `${角色ID} 没有任何目标: 镜头外推进无内容可推`;
  return null;
}

export function 镜头外审计行(候选: 镜头外候选[]): string {
  return 候选.length === 0
    ? '镜头外推进: 本轮无候选(节流或没有带目标的关键 NPC)'
    : `镜头外推进: ${候选.map(项 => 项.角色ID).join('、')}`;
}

export function 该推进了(命: 角色命运, 当前幕: number): boolean {
  if (命.状态 === '死亡' || 提取目标(命).length === 0) return false;
  const 上次幕 = Number(命.最后推进幕) || 0;
  return 上次幕 === 0 || 当前幕 - 上次幕 >= 镜头外间隔幕数;
}
