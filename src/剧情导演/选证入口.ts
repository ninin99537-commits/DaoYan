import type { 导演账本, 证据引用 } from './schema';
import type { 选证理由 } from './记忆检索';
import { 取到期伏笔, 取休眠伏笔 } from './证据链';
import { 是终态, 是未结束伏笔 } from './字段表';

export interface 选证上下文 {
  平静?: boolean;
  回响调档上限?: number;
}

function 挑回响证据(列表: 证据引用[] | undefined, 上限?: number) {
  const 源 = 列表 ?? [];
  if (!(typeof 上限 === 'number' && Number.isFinite(上限) && 上限 > 0) || 源.length <= 上限) return 源;
  const 最近 = new Set([...源].sort((a, b) => (Number(a.楼层) || 0) - (Number(b.楼层) || 0)).slice(-上限));
  return 源.filter(证 => 证.定位 === '待核' || 最近.has(证));
}

export function 收集必需引用(账本: 导演账本, 上下文: 选证上下文 = {}): 选证理由[] {
  const out: 选证理由[] = [];
  const push = (引用: string, 理由: string) => {
    const ref = String(引用 ?? '').trim().toUpperCase();
    if (ref) out.push({ 引用: ref, 理由 });
  };
  const push未核 = (列表: 证据引用[] | undefined, 理由: string) => {
    for (const 证 of 列表 ?? []) if (证.定位 !== '已核') push(证.记忆引用, 理由);
  };

  if (!上下文.平静) {
    for (const 到期 of 取到期伏笔(账本)) {
      const 条 = 到期.伏笔;
      const 标签 = `伏笔#${条.编号}(${到期.原因}${到期.逾期章数 > 0 ? `, 逾期 ${到期.逾期章数} 章` : ''})`;
      for (const 证 of 条.埋设证据 ?? []) push(证.记忆引用, `${标签} 埋设证据`);
      for (const 证 of 挑回响证据(条.中间回响, 上下文.回响调档上限)) push(证.记忆引用, `${标签} 中间回响`);
      for (const 证 of 条.兑现证据 ?? []) push(证.记忆引用, `${标签} 兑现证据`);
    }
  }

  for (const 命 of 账本.角色命运 ?? []) {
    if (命.状态 !== '活跃') push未核(命.状态证据, `命运「${命.角色ID}」状态证据待核(${命.状态})`);
    push未核(命.立场裂缝?.证据, `命运「${命.角色ID}」立场裂缝证据待核(${命.立场裂缝?.阶段 ?? ''})`);
  }
  for (const 债 of 账本.因果债 ?? []) push未核(债.证据, `因果债「${债.名}」证据待核(${债.状态})`);

  for (const 条 of 账本.伏笔 ?? []) {
    if (!是终态.伏笔(条)) push未核(条.兑现证据, `伏笔#${条.编号} 待核的兑现证据`);
  }

  if (!上下文.平静) {
    const 要读 = new Set<number>();
    for (const 义务 of 账本.章回?.契约?.义务 ?? []) {
      if (义务.维度 !== '伏笔') continue;
      for (const m of String(义务.目标引用).matchAll(/#?\s*(\d+)/g)) 要读.add(Number(m[1]));
    }
    if (!账本.章回?.契约) {
      for (const m of String(账本.当前指令?.伏笔现场 ?? '').matchAll(/#(\d+)/g)) 要读.add(Number(m[1]));
    }
    for (const 编号 of 要读) {
      const 条 = (账本.伏笔 ?? []).find(项 => 项.编号 === 编号);
      if (!条 || 是终态.伏笔(条)) continue;
      for (const 证 of [...(条.埋设证据 ?? []), ...挑回响证据(条.中间回响, 上下文.回响调档上限)]) {
        push(证.记忆引用, `本章义务指向伏笔#${编号}`);
      }
    }
  }

  for (const 项 of 账本.待读队列 ?? []) {
    push(项.记忆引用, `待读队列${项.目标 ? `(${项.目标})` : ''}${项.理由 ? `: ${项.理由}` : ''}`);
  }

  if (!上下文.平静) {
    for (const 项 of 取休眠伏笔(账本).slice(0, 2)) {
      for (const 证 of 项.伏笔.埋设证据 ?? []) push(证.记忆引用, `休眠伏笔#${项.伏笔.编号}(休眠 ${项.休眠章数} 章)`);
    }
    const 当前章 = Number(账本.章回?.章号) || 0;
    for (const 条 of 账本.伏笔 ?? []) {
      if (!是未结束伏笔(条)) continue;
      const m = String(条.回收窗口 ?? '').match(/第\s*(\d+)\s*章/);
      if (!m || Number(m[1]) !== 当前章 + 1) continue;
      for (const 证 of [...(条.埋设证据 ?? []), ...挑回响证据(条.中间回响, 上下文.回响调档上限)]) {
        push(证.记忆引用, `临近窗口伏笔#${条.编号}(第 ${Number(m[1])} 章到期)`);
      }
    }
  }

  return out;
}

export function 导演申请(账本: 导演账本): string[] {
  return (账本.待读队列 ?? []).filter(项 => 项.已读次数 === 0).map(项 => 项.记忆引用);
}

