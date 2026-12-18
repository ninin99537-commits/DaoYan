// 剧情导演 · 记忆读取（两级 · 双源：ACU / 内置记忆 DM / 关闭）
import type { Host } from './host';
import type { Settings, 导演账本, 记忆审计 } from './schema';
import { 建记忆检索器, 选证, 渲染索引块, 渲染纪要块, 空诊断, 归一引用, type 检索诊断, type 记忆检索器, type 选证理由 } from './记忆检索';
import { 建内置记忆检索器 } from './导演记忆';
import { 构造动态召回查询 } from './记忆向量';
import { 收集必需引用, 导演申请 } from './选证入口';
import { 读玩家纸条 } from './运行状态';
import { 挑高置信预调档 } from './混合召回';
import { 执行记忆决策精排 } from './决策模型';
import { 是终态 } from './字段表';

export interface 记忆读取结果 {
  索引块: string;
  纪要块: string;
  审计: 记忆审计;
  已读引用: string[];
  选证理由: Record<string, string>;
  诊断: 检索诊断;
  索引项: { 记忆引用: string; 时间跨度: string; 概览: string }[];
  实际来源: 'ACU' | '内置记忆' | '无';
  无可用记忆: boolean;
}

export async function 读取记忆(
  host: Pick<Host, 'worldbook'>,
  账本: 导演账本,
  设置: Settings,
  楼层: number,
  上下文: { 最近正文?: string; 有效平静?: boolean; 触发伏笔编号?: number[]; signal?: AbortSignal } = {},
): Promise<记忆读取结果> {
  const 有效平静 = 上下文.有效平静 ?? (!!设置.导演.平静模式 || 读玩家纸条().暂缓轮数 > 0);
  const 来源配置 = 设置.导演.记忆来源 ?? '自动';
  const 审计: 记忆审计 = { 楼层, 请求条数: 0, 读到条数: 0, 缺失: [], 歧义: [], 索引外: [], 扫描书: [], 索引条数: 0, 纪要字数: 0, 失败原因: '', 来源: '无', 时间: Date.now() };

  if (来源配置 === '关闭' || (!设置.导演.读取世界书 && 来源配置 === 'ACU')) {
    return { 索引块: '', 纪要块: '', 审计, 已读引用: [], 选证理由: {}, 索引项: [], 诊断: 空诊断(), 实际来源: '无', 无可用记忆: true };
  }

  let 检索器: 记忆检索器 | null = null;
  let 实际来源: 'ACU' | '内置记忆' | '无';
  let 索引项: { 记忆引用: string; 时间跨度: string; 概览: string }[] = [];
  let 诊断: 检索诊断 = 空诊断();

  const 收集触发伏笔必需 = (): 选证理由[] => {
    const 编号们 = new Set((上下文.触发伏笔编号 ?? []).map(Number).filter(n => Number.isFinite(n) && n > 0));
    if (!编号们.size) return [];
    const out: 选证理由[] = [];
    for (const 伏 of 账本.伏笔 ?? []) {
      if (!编号们.has(伏.编号) || 是终态.伏笔(伏)) continue;
      for (const 证 of 伏.埋设证据 ?? []) {
        const ref = 归一引用(证.记忆引用);
        if (ref) out.push({ 引用: ref, 理由: '决策雷达命中相关伏笔' });
      }
      const 回响 = [...(伏.中间回响 ?? [])].sort((a, b) => (Number(a.楼层) || 0) - (Number(b.楼层) || 0)).slice(-2);
      for (const 证 of 回响) {
        const ref = 归一引用(证.记忆引用);
        if (ref) out.push({ 引用: ref, 理由: '决策雷达命中相关伏笔' });
      }
    }
    return out;
  };
  const 必需列表: 选证理由[] = [...收集必需引用(账本, { 平静: 有效平静, 回响调档上限: 3 }), ...收集触发伏笔必需()];
  let 内置查询: ReturnType<typeof 构造动态召回查询> | null = null;

  const 启用内置 = async (): Promise<'内置记忆'> => {
    const 必含 = 必需列表.map(x => x.引用);
    内置查询 = 构造动态召回查询(账本, 上下文.最近正文 ?? '', 必含);
    检索器 = 建内置记忆检索器(账本.内置记忆 ?? [], {
      查询: 内置查询, 向量接口: 设置.向量接口, 账本, signal: 上下文.signal,
      报告模式: 模式 => { 审计.召回模式 = 模式; },
    });
    const 结果 = await 检索器.读当前索引();
    索引项 = 结果.索引;
    诊断 = 结果.诊断;
    return '内置记忆';
  };

  if (来源配置 === '内置记忆' || (来源配置 === '自动' && !设置.导演.读取世界书)) {
    实际来源 = await 启用内置();
  } else {
    const acu检索器 = 建记忆检索器(host, { includeGlobal: 设置.导演.读取全局世界书 });
    try {
      const 索引结果 = await acu检索器.读当前索引();
      索引项 = 索引结果.索引;
      诊断 = 索引结果.诊断;
    } catch (error) {
      审计.失败原因 = `读取记忆索引失败: ${error instanceof Error ? error.message : String(error)}`;
    }
    const 有ACU = 索引项.length > 0 || 诊断.索引来源.length > 0;
    if (有ACU || 来源配置 === 'ACU') {
      检索器 = acu检索器;
      实际来源 = 有ACU ? 'ACU' : '无';
    } else {
      审计.失败原因 = '';
      实际来源 = await 启用内置();
    }
  }

  审计.来源 = 实际来源;
  const 选 = 选证({
    必需: 必需列表,
    导演申请: 导演申请(账本),
    索引: 索引项,
  });
  const 异源正则 = ({ 内置记忆: /^AM\d+/i, ACU: /^DM\d+/i, 无: null } as const)[实际来源];
  const 本源引用 = 异源正则 ? 选.引用.filter(ref => !异源正则.test(ref)) : [...选.引用];

  if (审计.来源 === '内置记忆' && (账本.内置记忆 ?? []).length > 0) {
    const 查询 = 内置查询 ?? 构造动态召回查询(账本, 上下文.最近正文 ?? '', 必需列表.map(x => x.引用));
    const 启用精排 = !!(设置.决策?.启用 && 设置.决策?.记忆精排);
    const 预筛候选 = 挑高置信预调档(账本.内置记忆 ?? [], 查询, 账本, {
      排除编码: 本源引用,
      上限: 启用精排 ? 32 : 4,
      跳过最新条数: 2,
    });
    let 预调档编码们: string[] = [];
    let 预调档理由 = '混合算法自动预调档';
    if (启用精排 && 预筛候选.length > 0) {
      const 精排结果 = await 执行记忆决策精排({
        settings: 设置,
        查询文本: 上下文.最近正文 || 账本.章回?.主题 || '',
        候选记忆: 预筛候选.map(c => ({
          编码: c.条.编码,
          时间跨度: c.条.时间跨度,
          涉及角色: c.条.涉及角色,
          概览: c.条.概览,
          事实卡: c.条.事实卡,
        })),
        signal: 上下文.signal,
      });
      if (精排结果) {
        预调档编码们 = 精排结果.选中编码.slice(0, 4);
        预调档理由 = '决策精排自动预调档';
        审计.决策精排命中 = 精排结果.选中编码.length;
        if (精排结果.选中编码.length > 0) 审计.召回模式 = '决策精排';
      } else {
        预调档编码们 = 预筛候选.slice(0, 3).map(c => c.编码);
      }
    } else if (预筛候选.length > 0) {
      预调档编码们 = 预筛候选.slice(0, 3).map(c => c.编码);
    }
    const 已有集 = new Set(本源引用.map(归一引用));
    let 预调档新增数 = 0;
    for (const raw of 预调档编码们) {
      const ref = 归一引用(raw);
      if (!ref || 已有集.has(ref)) continue;
      已有集.add(ref);
      本源引用.push(ref);
      选.理由[ref] = 预调档理由;
      预调档新增数 += 1;
    }
    if (预调档新增数 > 0) 审计.预调档条数 = 预调档新增数;
  }

  审计.请求条数 = 本源引用.length;
  审计.扫描书 = 诊断.扫描书;
  审计.索引条数 = 索引项.length;
  审计.索引外 = 选.索引外申请;

  let 纪要结果: Awaited<ReturnType<记忆检索器['按引用读取']>> | null = null;
  if (检索器 && 本源引用.length > 0 && !上下文.signal?.aborted) {
    try {
      纪要结果 = await 检索器.按引用读取(本源引用);
    } catch (error) {
      审计.失败原因 = `按引用调档失败: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  if (纪要结果) {
    审计.读到条数 = 纪要结果.已找到.length;
    审计.缺失 = 纪要结果.缺失.map(项 => 项.引用);
    审计.歧义 = 纪要结果.诊断.歧义引用;
    审计.纪要字数 = 纪要结果.已找到.reduce((sum, 纪要) => sum + 纪要.正文.length, 0);
  }
  const 歧义集 = new Set(纪要结果?.诊断.歧义引用 ?? []);
  const 已核引用 = [...new Set((纪要结果?.已找到 ?? []).map(纪要 => 纪要.记忆引用))].filter(ref => !歧义集.has(ref));
  if (来源配置 === 'ACU' && 诊断.扫描书.length === 0 && !审计.失败原因) {
    审计.失败原因 = '没有可扫描的世界书(角色卡未绑定世界书且无聊天世界书)';
  }

  return {
    索引块: 渲染索引块(索引项, 诊断),
    纪要块: 纪要结果 ? 渲染纪要块(纪要结果, 诊断) : '',
    审计,
    已读引用: 已核引用,
    索引项,
    选证理由: 选.理由,
    诊断,
    实际来源,
    无可用记忆: 索引项.length === 0 && 已核引用.length === 0,
  };
}
