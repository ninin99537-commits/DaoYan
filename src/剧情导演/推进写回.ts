import type { 导演账本 } from './schema';

export const 强度下限 = 1;
export const 强度上限 = 10;

export function 写强度(账本: 导演账本, 冲突名: string, 模式: '设为' | '加一', 值?: number): boolean {
  const 名 = String(冲突名 ?? '').trim();
  if (!名) return false;
  const 条 = (账本.冲突 ?? []).find(item => String(item?.名 ?? '').trim() === 名);
  if (!条) return false;
  const 原值 = Number((条 as any).强度) || 强度下限;
  const 目标 = 模式 === '加一' ? 原值 + 1 : Number(值);
  (条 as any).强度 = Math.max(强度下限, Math.min(强度上限, Number.isFinite(目标) ? 目标 : 强度下限));
  return true;
}

export function 写回被改变计数(
  账本: 导演账本,
  出参: { 被改变更新: { 连续被改变: number; 连续被改变冲突: string }; 强度更新: Record<string, number> },
  下令本轮: boolean,
): void {
  const 统计沿用 = 账本.统计 ?? { 引擎调用次数: 0, 最后调用: 0 };
  账本.统计 = {
    ...统计沿用,
    引擎调用次数: (Number(统计沿用.引擎调用次数) || 0) + 1,
    最后调用: Date.now(),
    ...(下令本轮
      ? {
          连续被改变: Math.max(0, Number(出参.被改变更新?.连续被改变) || 0),
          连续被改变冲突: String(出参.被改变更新?.连续被改变冲突 ?? '').trim(),
        }
      : {}),
  };
  for (const [名, 强度] of Object.entries(出参.强度更新 ?? {})) {
    写强度(账本, 名, '设为', Number(强度));
  }
}
