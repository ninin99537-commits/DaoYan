import { 建提示条, 提示条模式列表, 提示条模式默认, 放行提示条 } from '../共用/提示条';
import type { ToastType, 提示条模式, 提示条状态事件, 配色键 } from '../共用/提示条';
import { 层序, 弹窗兜底配色, 弹窗变量, 悬浮球直径, 深色 } from './主题';

export type { ToastType, 提示条状态事件 };

export const 提示档列表 = 提示条模式列表;
export type 提示档 = 提示条模式;
export const 提示档默认: 提示档 = 提示条模式默认;

export const 旧提示档映射: Record<string, 提示档> = {
  全部: '全量',
  完成与异常: '全量',
  仅异常: '精简',
  关闭: '无',
};

export function 迁移旧提示档(值: unknown): unknown {
  return typeof 值 === 'string' && 值 in 旧提示档映射 ? 旧提示档映射[值] : 值;
}

export function 放行提示(档位: 提示档, kind: ToastType): boolean {
  return 放行提示条(档位, kind);
}

let 当前档位: 提示档 = 提示档默认;

export function 设提示档位(值: unknown): void {
  const 规范 = 迁移旧提示档(值);
  if ((提示档列表 as readonly string[]).includes(String(规范))) 当前档位 = 规范 as 提示档;
}

export function 取提示档位(): 提示档 {
  return 当前档位;
}

type 状态监听 = (事件: 提示条状态事件 | null) => void;
const 状态监听们 = new Set<状态监听>();

function 广播状态(事件: 提示条状态事件 | null): void {
  for (const 监听 of 状态监听们) {
    try {
      监听(事件);
    } catch {
      // 忽略单个监听异常
    }
  }
}

export function 订阅提示条状态(监听: 状态监听): () => void {
  状态监听们.add(监听);
  return () => 状态监听们.delete(监听);
}

export function 重置提示条状态(): void {
  广播状态(null);
}

const 兜底色: Record<配色键, string> = 弹窗兜底配色;

const 提示条 = 建提示条({
  前缀: 'dj',
  配色变量: 弹窗变量,
  配色兜底: 兜底色,
  严重度色: {
    success: '#f2b25c',
    info: '#8e8b85',
    warning: '#ef7d6c',
    error: `var(${弹窗变量.errorBorder},${兜底色.errorBorder})`,
  },
  球半径: 悬浮球直径 / 2,
  兜底锚点: (视口宽, 视口高) => ({ x: 视口宽 - 60, y: 视口高 - 130 }),
  堆栈层序: 层序.提示条堆栈,
  允许顶层: true,
  放行: type => 放行提示(当前档位, type),
  通知状态: 广播状态,
  外观: {
    圆角: 0,
    阴影: '0 10px 26px rgba(0, 0, 0, 0.22)',
    边线宽: 1,
    内边距: '9px 12px 10px 10px',
    字体: 深色.body,
    错误整块换色: true,
    错误大标记: false,
    修订标记: true,
    入场动画: 'djToastIn .22s cubic-bezier(.22,1,.36,1)',
    错误动画: 'djToastIn .22s cubic-bezier(.22,1,.36,1)',
    退场动画: 'djToastOut .18s ease forwards',
  },
});

export const showToast = 提示条.showToast;
export const toastSuccess = 提示条.toastSuccess;
export const toastInfo = 提示条.toastInfo;
export const toastWarning = 提示条.toastWarning;
export const toastError = 提示条.toastError;
export const setToastColors = 提示条.setToastColors;
export const setToastAnchor = 提示条.setToastAnchor;
export const setToastSuppressed = 提示条.setToastSuppressed;
