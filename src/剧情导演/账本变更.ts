import { saveData } from './快照';
import { renew本幕指令, sync编剧备忘 } from './注入';
import type { 导演账本, Settings } from './schema';

export interface 变更副作用 {
  重写备忘?: boolean;
  重注本幕?: boolean;
}

/** 视图改完账本后统一走的副作用链；落盘失败时不刷新世界书/注入并返回 false 供调用方回滚 */
export function 提交账本变更(账本: 导演账本, 设置: Settings, 副作用: 变更副作用 = {}): boolean {
  if (!saveData(账本)) return false;
  if (副作用.重写备忘 !== undefined) void sync编剧备忘(账本, 副作用.重写备忘, 设置);
  if (副作用.重注本幕 !== undefined) renew本幕指令(账本, 设置, 副作用.重注本幕);
  return true;
}