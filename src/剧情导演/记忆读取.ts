// 剧情导演 · 记忆读取（两级 · 双源：ACU / 内置记忆 DM / 关闭）
import type { Host } from './host';
import type { Settings, 导演账本, 记忆审计 } from './schema';
import { 建记忆检索器, 选证, 渲染索引块, 渲染纪要块, 空诊断, type 检索诊断, type 记忆检索器 } from './记忆检索';
import { 建内置记忆检索器 } from './导演记忆';
import { 构造动态召回查询 } from './记忆向量';
import { 收集必需引用, 导演申请 } from './选证入口';
import { 读玩家纸条 } from './运行状态';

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
  上下文: { 最近正文?: string; 有效平静?: boolean } = {},
): Promise<记忆读取结果> {
  const 有效平静 = 上下文.有效平静 ?? (!!设置.导演.平静模式 || 读玩家纸条().暂缓轮数 > 0);
  const 来源配置 = 设置.导演.记忆来源 ?? '自动';
  const 审计: 记忆审计 = {
    楼层,
    请求条数: 0,
    读到条数: 0,
    缺失: [],
    歧义: [],
    索引外: [],
    扫描书: [],
    索引条数: 0,
    纪要字数: 0,
    失败原因: '',
    来源: '无',
    时间: Date.now(),
  };

  if (来源配置 === '关闭' || (!设置.导演.读取世界书 && 来源配置 === 'ACU')) {
    return {
      索引块: '',
      纪要块: '',
      审计,
      已读引用: [],
      选证理由: {},
      索引项: [],
      诊断: 空诊断(),
      实际来源: '无',
      无可用记忆: true,
    };
  }

  let 检索器: 记忆检索器 | null = null;
  let 实际来源: 'ACU' | '内置记忆' | '无' = '无';
  let 索引项: { 记忆引用: string; 时间跨度: string; 概览: string }[] = [];
  let 诊断: 检索诊断 = 空诊断();

  const 启用内置 = async () => {
    const 必含 = 收集必需引用(账本, { 平静: 有效平静, 回响调档上限: 3 }).map(x => x.引用);
    检索器 = 建内置记忆检索器(账本.内置记忆 ?? [], {
      查询: 构造动态召回查询(账本, 上下文.最近正文 ?? '', 必含),
      向量接口: 设置.向量接口,
      报告模式: 模式 => {
        审计.召回模式 = 模式;
      },
    });
    实际来源 = '内置记忆';
    const 结果 = await 检索器.读当前索引();
    索引项 = 结果.索引;
    诊断 = 结果.诊断;
  };

  if (来源配置 === '内置记忆' || (来源配置 === '自动' && !设置.导演.读取世界书)) {
    await 启用内置();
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
      await 启用内置();
    }
  }

  审计.来源 = 实际来源;
  const 选 = 选证({
    必需: 收集必需引用(账本, { 平静: 有效平静, 回响调档上限: 3 }),
    导演申请: 导演申请(账本),
    索引: 索引项,
  });
  const 异源正则 = ({ 内置记忆: /^AM\d+/i, ACU: /^DM\d+/i, 无: null } as const)[实际来源];
  const 本源引用 = 异源正则 ? 选.引用.filter(ref => !异源正则.test(ref)) : 选.引用;
  审计.请求条数 = 本源引用.length;
  审计.扫描书 = 诊断.扫描书;
  审计.索引条数 = 索引项.length;
  审计.索引外 = 选.索引外申请;

  let 纪要结果: Awaited<ReturnType<记忆检索器['按引用读取']>> | null = null;
  if (检索器 && 本源引用.length > 0) {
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
