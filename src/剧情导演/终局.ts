import type { 导演账本 } from './schema';
import { 空指标, 计算判据 } from './指标';

export function 请求收官(账本: 导演账本): boolean {
  if (账本.已剧终 || 账本.收官请求) return false;
  账本.收官请求 = true;
  return true;
}

export function 落定剧终(账本: 导演账本): 导演账本 {
  账本.已剧终 = true;
  账本.收官请求 = false;
  账本.指标 = 账本.指标 ?? 空指标();
  账本.指标.终值 = 计算判据(账本);
  return 账本;
}

export function 解除剧终(账本: 导演账本): 导演账本 {
  账本.已剧终 = false;
  账本.收官请求 = false;
  账本.终局步 = 0;
  账本.待决死亡 = false;
  账本.死亡抉择 = '';
  账本.指标 = 账本.指标 ?? 空指标();
  账本.指标.终值 = null;
  return 账本;
}
