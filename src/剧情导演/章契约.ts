import type { 导演账本, 章义务, 章契约, 波形阶段, 义务维度, 章回 } from './schema';
import { 是终态 } from './字段表';
import { 证据验真, 证据可用 } from './证据链';

export const 章长区间: Record<'日常' | '推进' | '重量级', { 最少: number; 最多: number }> = {
  日常: { 最少: 8, 最多: 12 },
  推进: { 最少: 12, 最多: 18 },
  重量级: { 最少: 18, 最多: 26 },
};
export const 窗口比例 = { 最早: 0.3, 最晚: 0.85 } as const;
export const 饿死阈值 = { 章: 3, 场: 40 } as const;
export const 复盘禁判分词 = ['符合', '不符合', '达标', '未达标', '偏离', '良好', '较差', '优秀', '满分', '评分', '得分', '合格', '不合格'] as const;
export type 章分量 = keyof typeof 章长区间;

const EXIT_STATES = ['离开', '失踪', '死亡'];
const trim = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => Number(v) || 0;
const hasEv = (list: any) => (list ?? []).some((e: any) => 证据可用(e));
const toSet = (list: unknown[] | undefined) => new Set((list ?? []).map(trim).filter(Boolean));

export function 校验章长(分量: string, 预计场数: unknown): { 通过: boolean; 夹回后: number; 说明: string } {
  const r = 章长区间[分量 as 章分量] ?? 章长区间.推进;
  const n = Math.round(Number(预计场数));
  if (!Number.isFinite(n) || n <= 0) return { 通过: false, 夹回后: r.最少, 说明: `预计场数不是正数（收到 ${String(预计场数)}）→ 夹回 ${r.最少}` };
  if (n < r.最少) return { 通过: false, 夹回后: r.最少, 说明: `${n} 场低于${分量}下限 ${r.最少} → 夹回 ${r.最少}` };
  if (n > r.最多) return { 通过: false, 夹回后: r.最多, 说明: `${n} 场超过${分量}上限 ${r.最多} → 夹回 ${r.最多}` };
  return { 通过: true, 夹回后: n, 说明: `${n} 场在${分量}区间 ${r.最少}~${r.最多} 内` };
}

export function 换算窗口(预计场数: number, 起始层: number): { 最早层: number; 最晚层: number } {
  const n = Math.max(1, Math.round(num(预计场数)));
  const s = Math.max(1, Math.round(num(起始层) || 1));
  const lo = s + Math.floor(n * 窗口比例.最早);
  return { 最早层: lo, 最晚层: Math.max(lo, s + Math.ceil(n * 窗口比例.最晚) - 1) };
}

export function 判定饿死(账本: 导演账本, 当前章号: number, 保护角色: string[] = []): { 候选: 章义务[]; 说明: string } {
  void 保护角色;
  const ch = Math.round(num(当前章号));
  const out: 章义务[] = [];
  const seen = new Set<string>();
  const cur = 账本.章回?.契约;
  for (const d of cur?.义务 ?? []) {
    if (d.状态 === '已撤下' || 判定达成(d, 账本, '').达成) continue;
    const open = Number(d.窗口开启章);
    if (Number.isFinite(open) && open > 0 && !(num(d.首次入选章) > 0) && ch - open >= 饿死阈值.章) {
      out.push(d);
      seen.add(d.目标引用);
    }
  }
  const picked = new Set<string>();
  const scan = (list?: 章义务[]) => {
    for (const d of list ?? []) {
      const ref = trim(d?.目标引用);
      if (ref && (num(d.首次入选章) > 0 || d.状态 === '已达成' || d.状态 === '已撤下')) picked.add(ref);
    }
  };
  scan(cur?.义务);
  for (const old of 账本.历史档案?.章回 ?? []) scan(old?.契约?.义务);

  const act = num(账本.已分析轮数);
  for (const f of 账本.伏笔 ?? []) {
    if (是终态.伏笔(f)) continue;
    const id = trim((f as any).编号);
    const ref = id ? `伏笔#${id}` : '';
    if (!ref || seen.has(ref) || picked.has(ref)) continue;
    const open = num((f as any).目标窗口?.最早章);
    const buryCh = num((f as any).埋设章);
    const buryAct = num((f as any).埋设场);
    if (!((open > 0 && ch > 0 && ch - open >= 饿死阈值.章) || (buryAct > 0 && act > 0 && act - buryAct >= 饿死阈值.场))) continue;
    out.push({ 维度: '伏笔', 目标引用: ref, 窗口: { 最早层: 0, 最晚层: 0 }, 状态: '顺延中', 窗口开启章: open || Math.max(1, buryCh || ch - 饿死阈值.章) });
    seen.add(ref);
  }
  out.sort((a, b) => Number(a.窗口开启章) - Number(b.窗口开启章) || String(a.目标引用).localeCompare(String(b.目标引用)));
  return { 候选: out, 说明: out.length ? `${out.length} 条义务已连续 ${饿死阈值.章} 章没被选中` : '没有饿死的义务' };
}

export function 波形建议(账本: 导演账本, 当前层?: number, 阈值 = 3): { 阶段: 波形阶段; 理由: string } {
  const ch = 账本.章回;
  const c = ch?.契约;
  if (!c) return { 阶段: '蓄势', 理由: '没有契约 → 默认蓄势' };
  const total = Math.max(1, Math.round(num(c.预计场数)));
  const start = Math.max(1, num(ch?.起始场) || 1);
  const now = Number.isFinite(Number(当前层)) && Number(当前层) > 0 ? Number(当前层) : num(账本.已分析轮数);
  const played = Math.max(1, now - start + 1);
  const ratio = played / total;
  if (ch?.进度 === '收束') return { 阶段: '收势', 理由: `章回进度已是「收束」（已演 ${played}/${total} 场）→ 落地后果` };
  if (ratio > 窗口比例.最晚) return { 阶段: '收势', 理由: `已演 ${played}/${total} 场（超过 85%，进度未标收束）→ 兜底判收势` };
  const low = Math.max(0, num(账本.张力?.连续低张力));
  if (low >= 阈值) return { 阶段: '转折', 理由: `连续 ${low} 场低张力 → 该翻一次，别再蓄势` };
  if (ratio >= 0.5 && c.波形 !== '转折' && c.波形 !== '收势') return { 阶段: '转折', 理由: `已演 ${played}/${total} 场（过半）而波形仍是蓄势 → 强制转折` };
  if (c.波形 === '转折') return { 阶段: '收势', 理由: '上一段已是转折 → 进入收势' };
  if (c.波形 === '收势') return { 阶段: '收势', 理由: '已进入收势 → 保持收束直到收章' };
  return { 阶段: '蓄势', 理由: `已演 ${played}/${total} 场，仍在蓄势期` };
}

export function 波形复盘(契约: 章契约 | null | undefined, 实际节拍史: string[]): string {
  if (!契约) return '';
  const hist = (实际节拍史 ?? []).filter(x => !!trim(x));
  const 块: string[] = [];
  块.push('【本章波形】（只呈现，不判分）');
  块.push(`承诺：${契约.波形 ?? '（未声明）'}`);
  块.push(`实际：${hist.length ? hist.join(' → ') : '（没有节拍记录）'}`);
  return 块.join('\n');
}

interface DimSpec {
  re: RegExp;
  done: (b: 导演账本, name: string) => { 达成: boolean; 说明: string };
  exists: (b: 导演账本, name: string) => { 存在: boolean; 原因?: string };
  anchor: (b: 导演账本, name: string) => string;
}

const DIM_MAP: Record<义务维度, DimSpec> = {
  伏笔: {
    re: /^伏笔\s*[#＃]\s*(.+)$/,
    done: (b, n) => {
      const r = [...(b.伏笔 ?? []), ...(b.历史档案?.伏笔 ?? [])].find(x => trim(x?.编号) === n) as any;
      const okSt = !!r && 是终态.伏笔(r);
      const okEv = !!r && hasEv(r.兑现证据);
      return {
        达成: okSt && okEv,
        说明: !r ? `伏笔#${n} 不在账本也不在档案里` : okSt ? (okEv ? `伏笔#${n} 状态「${r.状态}」且兑现证据可用` : `伏笔#${n} 状态「${r.状态}」但**兑现证据没有一条可用** → 不算达成`) : `伏笔#${n} 状态「${r.状态}」`,
      };
    },
    exists: (b, n) => {
      const r = (b.伏笔 ?? []).find(x => trim(x?.编号) === n);
      return !r ? { 存在: false, 原因: `伏笔#${n} 不在活动伏笔账里` } : 是终态.伏笔(r) ? { 存在: false, 原因: `伏笔#${n} 已经是终态「${r.状态}」` } : { 存在: true };
    },
    anchor: (b, n) => trim((b.伏笔 ?? []).find(x => trim(x?.编号) === n)?.公开线头),
  },
  命运: {
    re: /^(?:角色|命运)\s*[:：]\s*(.+)$/,
    done: (b, n) => {
      const r = (b.角色命运 ?? []).find(x => trim(x?.角色ID) === n) as any;
      const ex = !!r && EXIT_STATES.includes(String(r.状态));
      const exEv = !!r && hasEv(r.状态证据);
      const tr = !!r && String(r.立场裂缝?.阶段 ?? '') === '已倒戈';
      const trEv = !!r && hasEv(r.立场裂缝?.证据);
      return {
        达成: (ex && exEv) || (tr && trEv),
        说明: !r ? `角色「${n}」不在命运册里` : ex ? (exEv ? `角色「${n}」状态「${r.状态}」且状态证据可用` : `角色「${n}」状态「${r.状态}」但**状态证据没有一条可用** → 不算达成`) : tr ? (trEv ? `角色「${n}」立场裂缝「已倒戈」且证据可用` : `角色「${n}」立场裂缝「已倒戈」但**证据没有一条可用** → 不算达成`) : `角色「${n}」状态「${r.状态}」`,
      };
    },
    exists: (b, n) => {
      const r = (b.角色命运 ?? []).find(x => trim(x?.角色ID) === n);
      return !r ? { 存在: false, 原因: `角色「${n}」不在角色命运册里` } : EXIT_STATES.includes(String(r.状态 ?? '')) ? { 存在: false, 原因: `角色「${n}」已处于终结态「${r.状态}」` } : { 存在: true };
    },
    anchor: (b, n) => {
      const r = (b.角色命运 ?? []).find(x => trim(x?.角色ID) === n);
      return (r?.当前关系 ?? []).map(x => (trim(x?.未解矛盾) ? `与${x.对方ID}矛盾未解` : '')).find(Boolean) ?? '';
    },
  },
  冲突: {
    re: /^冲突\s*[:：]\s*(.+)$/,
    done: (b, n) => {
      const r = [...(b.冲突 ?? []), ...(b.历史档案?.冲突 ?? [])].find(x => trim(x?.名) === n) as any;
      const okSt = !!r && String(r?.阶段 ?? '') === '已收档';
      const hasCost = !!r && (b.代价 ?? []).some((c: any) => trim(c?.落点).includes(n));
      return {
        达成: okSt && hasCost,
        说明: !r ? `冲突「${n}」不在账本也不在档案里` : okSt ? (hasCost ? `冲突「${n}」阶段「${r.阶段}」且代价已落账` : `冲突「${n}」阶段「${r.阶段}」但**没有代价落点** → 空手收档不算达成`) : `冲突「${n}」阶段「${r.阶段}」`,
      };
    },
    exists: (b, n) => {
      const r = (b.冲突 ?? []).find(x => trim(x?.名) === n);
      return !r ? { 存在: false, 原因: `冲突「${n}」不在活动冲突账里` } : 是终态.冲突(r) ? { 存在: false, 原因: `冲突「${n}」已经收档` } : { 存在: true };
    },
    anchor: (b, n) => {
      const r = (b.冲突 ?? []).find(x => trim(x?.名) === n);
      const foe = trim(r?.对立面), stake = trim(r?.赌注);
      return [foe ? `对立：${foe}` : '', stake ? `赌注：${stake}` : ''].filter(Boolean).join('｜');
    },
  },
  两难: {
    re: /^两难\s*[:：]\s*(.+)$/,
    done: (b, n) => {
      const r = (b.两难困境 ?? []).find(x => trim(x?.名) === n);
      const okSt = !!r && (r.状态 === '已抉择' || r.状态 === '已消解');
      const okRes = !!r && (r.状态 === '已消解' || trim(r.结果).length > 0);
      return {
        达成: okSt && okRes,
        说明: !r ? `两难「${n}」不在两难困境账里` : okSt ? (okRes ? `两难「${n}」状态「${r.状态}」且已记录抉择结果` : `两难「${n}」状态「已抉择」但**没写明结果与代价** → 不算达成`) : `两难「${n}」状态「${r.状态}」`,
      };
    },
    exists: (b, n) => {
      const r = (b.两难困境 ?? []).find(x => trim(x?.名) === n);
      return !r ? { 存在: false, 原因: `两难「${n}」不在两难困境账里` } : (r.状态 === '已抉择' || r.状态 === '已消解') ? { 存在: false, 原因: `两难「${n}」已结束（${r.状态}）` } : { 存在: true };
    },
    anchor: (b, n) => {
      const r = (b.两难困境 ?? []).find(x => trim(x?.名) === n);
      return r && r.状态 === '摊牌' && (r.选项A || r.选项B) ? `${r.选项A || 'A'} vs ${r.选项B || 'B'}` : '';
    },
  },
};

export function 解析引用(目标引用: string): { 维度: 义务维度; 名字: string } | null {
  let s = trim(目标引用);
  for (let i = 0; i < 3 && s; i++) {
    const next = s.replace(/\s*[（(][^（()）]*[）)]\s*$/, '').trim();
    if (next === s) break;
    s = next;
  }
  if (!s) return null;
  for (const [dim, spec] of Object.entries(DIM_MAP) as [义务维度, DimSpec][]) {
    const m = spec.re.exec(s);
    if (m) return { 维度: dim, 名字: m[1].trim() };
  }
  return null;
}

export function 判定达成(
  义务: 章义务,
  账本: 导演账本,
  本轮正文: string,
  AI举证?: { 已达成?: boolean; 正文原句?: string } | null,
): { 达成: boolean; 依据: '账本' | '举证' | '无'; 说明: string } {
  const ref = 解析引用(义务.目标引用);
  if (!ref) return { 达成: false, 依据: '无', 说明: `目标引用认不出来（${义务.目标引用}）→ 不猜，按未达成处理` };
  const chk = DIM_MAP[ref.维度].done(账本, ref.名字);
  if (chk.达成) return { 达成: true, 依据: '账本', 说明: `${chk.说明} → 已达成` };
  const quote = trim(AI举证?.正文原句);
  if (AI举证?.已达成 && quote) {
    const v = 证据验真(quote, 本轮正文);
    return v.找到
      ? { 达成: true, 依据: '举证', 说明: `账本没记（${chk.说明}），但正文里确实有「${v.原句}」→ 改判达成，记「账本漏记」` }
      : { 达成: false, 依据: '无', 说明: `声称已达成，但${v.原因} → 维持未达成` };
  }
  return { 达成: false, 依据: '无', 说明: `${chk.说明} → 未达成` };
}

function renderAnchor(d: 章义务, b?: 导演账本 | null): string {
  const base = d.目标引用;
  if (!b || /[（(].+[）)]$/.test(base)) return base;
  const ref = 解析引用(base);
  const a = ref ? DIM_MAP[ref.维度].anchor(b, ref.名字) : '';
  return a ? `${base}（${a}）` : base;
}

export function 渲染契约摘要(契约: 章契约 | null | undefined, 当前场?: number, 账本?: 导演账本 | null): string {
  if (!契约) return '';
  const total = Math.max(1, Math.round(num(契约.预计场数)));
  const cur = Math.max(1, Math.round(num(当前场) || 1));
  const rem = (契约.义务 ?? []).filter(x => x.状态 !== '已撤下' && x.状态 !== '已达成' && (账本 ? !判定达成(x, 账本, '').达成 : x.状态 === '顺延中'));
  const 块: string[] = [];
  块.push(`【本章】第 ${cur} 场 / 预计 ${total} 场`);
  块.push(rem.length ? `【剩余义务】${rem.map((x, i) => `${'①②③④⑤'[i] ?? `(${i + 1})`} ${renderAnchor(x, 账本)}`).join('  ')}` : '【剩余义务】（无）');
  return 块.join('\n');
}

export function 渲染章末复盘(
  契约: 章契约 | null | undefined,
  达成结果: { 目标引用: string; 达成: boolean; 依据: string }[],
  实际节拍史: string[] = [],
  章号?: number,
): string {
  if (!契约) return '';
  const chText = Number.isFinite(Number(章号)) && Number(章号) > 0 ? String(Math.round(Number(章号))) : '?';
  const 块: string[] = [`【第 ${chText} 章 · 契约复盘】`];
  for (const d of 契约.义务 ?? []) {
    const res = 达成结果.find(x => x.目标引用 === d.目标引用);
    const mark = res?.达成 ? '✓ 达成' : d.状态 === '已撤下' ? '✗ 已撤下（未兑现）' : '… 顺延';
    const src = res?.达成 && res.依据 === '举证' ? '（AI 举证，账本漏记）' : '';
    块.push(`  ${mark} ${d.目标引用}${src}`);
  }
  const wave = 波形复盘(契约, 实际节拍史);
  if (wave) 块.push(wave);
  return 块.join('\n');
}

interface Candidate { 维度: 义务维度; 目标引用: string; 急迫度: number; 新鲜度?: number; 理由: string; 仅兜底?: boolean; }

const FORESHADOW_URG: Record<string, number> = { 待兑现: 0, 发酵: 1, 潜伏: 2, 埋下: 3 };
const CONFLICT_URG: Record<string, number> = { 收束: 0, 决战: 1, 僵持: 2, 升级: 3, 铺垫: 4 };

const 是过客 = (m: any, b: 导演账本): boolean => {
  const id = trim(m?.角色ID);
  const 挂钩 = id === trim(b.书纲?.B线?.谁) || id === trim(b.书纲?.宿命镜像?.谁)
    || (b.章回?.契约?.义务 ?? []).some(x => x.状态 !== '已撤下' && trim(x.目标引用) === `角色:${id}`)
    || (b.弧线 ?? []).some(x => !是终态.弧线(x) && trim(x?.角色) === id)
    || (b.冲突 ?? []).some(x => !是终态.冲突(x) && trim(x?.对立面).split(/[、，,；;/|&]+/).some(s => s.trim() === id))
    || (b.伏笔 ?? []).some(x => !是终态.伏笔(x) && [...(x.关联角色 ?? []), ...(x.知情角色 ?? [])].some(r => trim(r) === id));
  if (挂钩 || num(m?.登场场数) >= 2 || m?.定位 === '核心' || m?.定位 === '配角'
    || (m?.持久后果 ?? []).some((x: any) => x?.状态 === '持续' || x?.状态 === '已缓解')
    || (m?.永久后果 ?? []).some((x: any) => !!trim(x)) || (!!m?.立场裂缝 && m.立场裂缝.阶段 !== '已化解')) return false;
  if (m?.定位 === '过客') return true;
  return !((!!m?.状态 && m.状态 !== '活跃') || [...(m?.独立目标 ?? []), ...(m?.未竟计划 ?? []), ...(m?.承诺与债务 ?? [])].some(x => !!trim(x)) || (m?.当前关系 ?? []).some((r: any) => !!trim(r?.未解矛盾)));
};

function collectCandidates(b: 导演账本, protectedRoles: string[]): Candidate[] {
  const out: Candidate[] = [];
  const prot = toSet(protectedRoles);
  const act = num(b.已分析轮数);
  for (const f of b.伏笔 ?? []) {
    const id = !是终态.伏笔(f) ? trim((f as any).编号) : '';
    if (id) out.push({ 维度: '伏笔', 目标引用: `伏笔#${id}`, 急迫度: FORESHADOW_URG[String((f as any).状态)] ?? 9, 理由: `伏笔#${id} 状态「${(f as any).状态}」` });
  }
  for (const c of b.冲突 ?? []) {
    const name = !是终态.冲突(c) ? trim((c as any).名) : '';
    if (name) out.push({ 维度: '冲突', 目标引用: `冲突:${name}`, 急迫度: CONFLICT_URG[String((c as any).阶段)] ?? 9, 理由: `冲突「${name}」阶段「${(c as any).阶段}」` });
  }
  const protags = toSet([b.当前视角, b.续演视角]);
  const arcRoles = toSet((b.弧线 ?? []).map(x => (x as any).角色));
  for (const m of b.角色命运 ?? []) {
    const id = trim((m as any).角色ID);
    if (!id || protags.has(id) || prot.has(id) || EXIT_STATES.includes(String((m as any).状态 ?? '')) || 是过客(m, b)) continue;
    const hasArc = arcRoles.has(id);
    const hasPlan = ((m as any).未竟计划 ?? []).length > 0;
    const rels = ((m as any).当前关系 ?? []).filter((r: any) => trim(r?.未解矛盾).length > 0);
    const hasRel = rels.length > 0;
    const crack = (m as any).立场裂缝;
    const crackHot = !!crack && (crack.阶段 === '逼近临界' || crack.阶段 === '动摇');
    const 登场够 = num((m as any).登场场数) >= 3;
    if (!hasArc && !hasPlan && !登场够 && !crackHot && !hasRel) continue;
    const staleRel = hasRel && !登场够 && !hasArc && !crackHot && rels.every((r: any) => { const s = num(r?.矛盾起始场); return s <= 0 || (act > 0 && act - s > 14); });
    const tension = crackHot || hasArc || (hasRel && !staleRel);
    out.push({
      维度: '命运', 目标引用: `角色:${id}`, 仅兜底: !tension,
      急迫度: crack?.阶段 === '逼近临界' ? 1 : crack?.阶段 === '动摇' ? 2 : hasArc ? 3 : tension ? 4 : 6,
      理由: `角色「${id}」${crackHot ? `立场裂缝「${crack.阶段}」` : hasArc ? '有弧线' : hasRel ? '存在未解矛盾' : hasPlan ? '有未竟计划' : `已登场 ${num((m as any).登场场数)} 场`}`,
    });
  }
  (b.两难困境 ?? [])
    .filter(x => trim(x?.名) && x.状态 === '摊牌')
    .sort((a, b) => num((b as any).建立场) - num((a as any).建立场) || String(a?.名 ?? '').localeCompare(String(b?.名 ?? '')))
    .forEach((x, i) => {
      const name = trim(x.名), born = num((x as any).建立场), stale = act > 0 && born > 0 && act - born > 14;
      out.push({ 维度: '两难', 目标引用: `两难:${name}`, 急迫度: !stale && i === 0 ? 0 : 5, 新鲜度: born, 仅兜底: stale, 理由: `两难「${name}」已摊牌，需本章逼出抉择` });
    });
  return out.sort((a, b) => a.急迫度 - b.急迫度 || (b.新鲜度 ?? 0) - (a.新鲜度 ?? 0) || a.目标引用.localeCompare(b.目标引用));
}

function prevCarried(b: 导演账本, curCh: number): Map<string, { 落空章数: number; 首次入选章?: number }> {
  const map = new Map<string, { 落空章数: number; 首次入选章?: number }>();
  const prev = [...(b.历史档案?.章回 ?? [])].filter(x => x && num(x.章号) > 0 && num(x.章号) < curCh && x.契约?.义务?.length).sort((a, b) => num(b.章号) - num(a.章号))[0];
  if (!prev?.契约?.义务) return map;
  const protags = toSet([b.当前视角, b.续演视角]);
  for (const d of prev.契约.义务) {
    const miss = Math.max(0, num(d.落空章数));
    const ref = trim(d.目标引用);
    if (d.状态 !== '顺延中' || miss <= 0 || !ref) continue;
    const p = 解析引用(ref);
    if ((p?.维度 === '命运' && protags.has(p.名字)) || 判定达成(d, b, '').达成) continue;
    map.set(ref, { 落空章数: miss, 首次入选章: num(d.首次入选章) || num(prev.章号) });
  }
  return map;
}

export function 引用存在于账本(账本: 导演账本, 解析: { 维度: 义务维度; 名字: string }): { 存在: boolean; 原因?: string } {
  return DIM_MAP[解析.维度].exists(账本, 解析.名字);
}

export function 建契约(
  账本: 导演账本,
  参数: { 分量: string; 自报场数: unknown; 章调?: string; 起始层: number; 当前章号: number; 保护角色?: string[] },
): { 契约: 章契约; 拒绝: string[] } {
  const 拒绝: string[] = [];
  const chk = 校验章长(参数.分量, 参数.自报场数);
  if (!chk.通过) 拒绝.push(`契约：${chk.说明}`);
  const scenes = chk.夹回后;
  const win = 换算窗口(scenes, 参数.起始层);
  const ch = Math.max(1, Math.round(num(参数.当前章号) || 1));
  const cands = collectCandidates(账本, 参数.保护角色 ?? []);
  const carry = prevCarried(账本, ch);
  const starved = 判定饿死(账本, ch, 参数.保护角色 ?? []);
  const starvedSet = new Set(starved.候选.map(x => x.目标引用));
  const ordered = [
    ...cands.filter(x => starvedSet.has(x.目标引用)),
    ...cands.filter(x => !starvedSet.has(x.目标引用) && carry.has(x.目标引用)),
    ...cands.filter(x => !starvedSet.has(x.目标引用) && !carry.has(x.目标引用)),
  ];
  if (starved.候选.length) 拒绝.push(`契约：${starved.说明} → 本轮强制排进义务`);

  const duties: 章义务[] = [];
  const addDuty = (c: Candidate) => {
    if (duties.length >= 3 || duties.some(x => x.目标引用 === c.目标引用)) return;
    const prev = carry.get(c.目标引用);
    duties.push({
      维度: c.维度, 目标引用: c.目标引用, 窗口: win, 状态: '顺延中',
      窗口开启章: ch, 首次入选章: prev?.首次入选章 ?? ch, ...(prev && prev.落空章数 > 0 ? { 落空章数: prev.落空章数 } : {}),
    });
  };
  for (const c of ordered) {
    if (!c.仅兜底 || starvedSet.has(c.目标引用) || carry.has(c.目标引用)) addDuty(c);
  }
  if (!duties.length) {
    const fb = ordered.find(c => c.仅兜底);
    if (fb) addDuty(fb);
  }
  if (!duties.length) 拒绝.push('契约：账本里没有可做义务的线（伏笔/冲突/命运都没候选）');
  return { 契约: { 预计场数: scenes, 章调: trim(参数.章调), 波形: '蓄势', 义务: duties }, 拒绝 };
}

export function 强制开新章(
  账本: 导演账本,
  参数: { 分量?: string; 自报场数?: unknown; 章调?: string; 保护角色?: string[]; 楼层?: number; 上一轮章号?: number } = {},
): { 触发: boolean; 新章号: number; 拒绝: string[] } {
  const 拒绝: string[] = [];
  const ch = 账本.章回;
  if (!ch || !账本.当前指令 || ch.契约 || num(ch.章号) > num(参数.上一轮章号 ?? ch.章号)) return { 触发: false, 新章号: 0, 拒绝 };
  const nextCh = Math.max(0, Math.round(num(ch.章号))) + 1;
  const start = Math.max(1, num(账本.已分析轮数) || 1);
  const rep = trim(参数.分量);
  if (!rep) 拒绝.push(`本章分量未经导演自报，按默认推进章起（第 ${nextCh} 章，12 场）`);
  账本.章回 = { 章号: nextCh, 主题: '', 计划高潮: '', 进度: '铺垫', 起始场: start } as any;
  const built = 建契约(账本, { 分量: rep || '推进', 自报场数: rep ? 参数.自报场数 : 12, 章调: 参数.章调, 起始层: start, 当前章号: nextCh, 保护角色: 参数.保护角色 });
  账本.章回!.契约 = built.契约;
  拒绝.push(...built.拒绝);
  return { 触发: true, 新章号: nextCh, 拒绝 };
}

export function 维护契约(
  账本: 导演账本,
  参数: {
    分量?: string; 自报场数?: unknown; 章调?: string; 保护角色?: string[]; 平静?: boolean;
    契约维护?: { 新增?: unknown[]; 撤下?: unknown[]; 说明?: string; 章调?: string } | null; 接管轮数?: number;
  } = {},
): { 重建: boolean; 拒绝: string[] } {
  const 拒绝: string[] = [];
  const ch = 账本.章回;
  const chNo = ch ? Math.round(num(ch.章号)) : 0;
  if (!ch || chNo <= 0 || 参数.平静) return { 重建: false, 拒绝 };

  const cur = ch.契约;
  if (cur && (cur.义务 ?? []).length > 0) {
    const m = 参数.契约维护;
    const duties = [...(cur.义务 ?? [])];
    if (m && typeof m === 'object') {
      for (const raw of Array.isArray(m.撤下) ? m.撤下 : []) {
        const ref = trim(raw);
        if (!ref) continue;
        const hit = duties.find(x => x.目标引用 === ref);
        if (!hit) { 拒绝.push(`契约维护：要撤下的「${ref}」不在本章义务里 → 忽略`); continue; }
        if (hit.状态 === '已撤下' || hit.状态 === '已达成' || 判定达成(hit, 账本, '').达成) continue;
        hit.状态 = '已撤下';
        拒绝.push(`契约维护：义务「${ref}」由导演撤下（理由：${trim(m.说明) || '未写'}）`);
      }
      const prot = toSet(参数.保护角色);
      const hasData = !!(账本.伏笔?.length || 账本.冲突?.length || 账本.角色命运?.length || 账本.两难困境?.length);
      for (const item of Array.isArray(m.新增) ? m.新增 : []) {
        const ref = trim((item as any)?.目标引用);
        if (!ref) continue;
        const dim = trim((item as any)?.维度);
        const parsed = 解析引用(ref);
        const reject = (msg: string) => { 拒绝.push(`契约维护：新增的「${ref}」${msg}`); };
        if (!parsed) { reject('认不出维度（要写 伏笔#N / 冲突:名 / 角色:名 / 两难:名）→ 整条拒绝'); continue; }
        if (dim && dim !== parsed.维度) { reject(`标了维度「${dim}」但引用是「${parsed.维度}」→ 整条拒绝`); continue; }
        if (parsed.维度 === '命运' && prot.has(parsed.名字)) { reject('在保护名单里 → 整条拒绝'); continue; }
        if (hasData) {
          const ex = 引用存在于账本(账本, parsed);
          if (!ex.存在) { reject(`不存在于账本（${ex.原因}）→ 整条拒绝`); continue; }
        }
        if (duties.some(x => x.目标引用 === ref)) { reject('已在本章义务里 → 忽略'); continue; }
        if (duties.filter(x => x.状态 !== '已撤下' && x.状态 !== '已达成' && !判定达成(x, 账本, '').达成).length >= 3) { reject('超出 3 条上限 → 拒绝'); continue; }
        duties.push({
          维度: parsed.维度, 目标引用: ref,
          窗口: (cur.义务 ?? [])[0]?.窗口 ?? 换算窗口(num(cur.预计场数) || 12, num(ch.起始场) || 1),
          状态: '顺延中', 窗口开启章: chNo, 首次入选章: chNo,
        });
        拒绝.push(`契约维护：新增义务「${ref}」（理由：${trim((item as any)?.理由) || '未写'}）`);
      }
    }
    const tone = m && typeof m === 'object' && typeof (m as any).章调 === 'string' ? trim((m as any).章调) : '';
    ch.契约 = { ...cur, ...(tone ? { 章调: tone } : {}), 义务: duties, 波形: 波形建议(账本, num(账本.已分析轮数) || 1).阶段 };
    return { 重建: false, 拒绝 };
  }

  const start = Math.max(1, num(ch.起始场) || num(账本.已分析轮数) || 1);
  const built = 建契约(账本, {
    分量: String(参数.分量 ?? '推进'), 自报场数: 参数.自报场数 ?? 12, 章调: 参数.章调,
    起始层: Math.max(1, start - Math.max(0, num(账本.平静场数))), 当前章号: chNo, 保护角色: 参数.保护角色,
  });
  ch.契约 = built.契约;
  return { 重建: true, 拒绝: [...拒绝, ...built.拒绝] };
}

export function 核验章末(
  账本: 导演账本,
  本轮正文: string,
  AI举证?: { 目标引用: string; 已达成?: boolean; 正文原句?: string }[] | null,
  旧章回?: 章回 | null,
  章末 = true,
): { 结果: { 目标引用: string; 达成: boolean; 依据: '账本' | '举证' | '无'; 说明: string }[]; 应撤下: 章义务[]; 应加码: string[]; 拒绝: string[] } {
  const c = (旧章回?.契约 ? 旧章回 : 账本.章回)?.契约;
  if (!c) return { 结果: [], 应撤下: [], 应加码: [], 拒绝: ['章末核验：本章没有契约'] };
  const 结果: { 目标引用: string; 达成: boolean; 依据: '账本' | '举证' | '无'; 说明: string }[] = [];
  const 应撤下: 章义务[] = [];
  const 应加码: string[] = [];
  const 拒绝: string[] = [];
  for (const d of c.义务 ?? []) {
    if (d.状态 === '已撤下') { 结果.push({ 目标引用: d.目标引用, 达成: false, 依据: '无', 说明: '已撤下（未兑现）' }); continue; }
    const res = 判定达成(d, 账本, 本轮正文, (AI举证 ?? []).find(x => x.目标引用 === d.目标引用) ?? null);
    结果.push({ 目标引用: d.目标引用, 达成: res.达成, 依据: res.依据, 说明: res.说明 });
    if (res.达成) { d.状态 = '已达成'; continue; }
    if (!章末) continue;
    const miss = num(d.落空章数) + 1;
    d.落空章数 = miss;
    if (miss >= 2) {
      d.状态 = '已撤下';
      应撤下.push(d);
      应加码.push('代价落账');
      if (d.维度 === '冲突') 应加码.push(`冲突强度:${d.目标引用}`);
      拒绝.push(`契约：义务「${d.目标引用}」连续 ${miss} 章未兑现 → 撤下，记「未兑现」+ 世界加码 + 重排新义务`);
    } else {
      拒绝.push(`契约：义务「${d.目标引用}」未达成 → 顺延（落空 ${miss}/2）`);
    }
  }
  return { 结果, 应撤下, 应加码, 拒绝 };
}
