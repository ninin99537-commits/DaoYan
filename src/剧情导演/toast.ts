// 剧情导演 · 悬浮球旁提示条: 贴球出现, 暗房/素白主题联动, 四档事件闸门。
//
// 可观测性: **事件用条(短暂、可关), 状态用球(常驻、安静)**。四档闸门设在 `showToast` 出口，
// 所有调用点自动受同一档管。
// 渲染机制(DOM 结构 / 堆叠 / 贴球定位 / 计时退场 / 面板开合抑制)在 共用/提示条.ts。
import { 建提示条 } from '../共用/提示条';
import type { ToastType, 配色键 } from '../共用/提示条';
import { 层序, 弹窗兜底配色, 弹窗变量, 悬浮球直径, 深色 } from './主题';

export type { ToastType };

/** 提示条档位(设置页 `导演.提示条` 的取值; schema.ts 直接引用这份常量) */
export const 提示档列表 = ['全部', '完成与异常', '仅异常', '关闭'] as const;
export type 提示档 = (typeof 提示档列表)[number];
/** 默认「完成与异常」: 每轮最多一条(完成或失败)。**开始推进**是 info, 默认不出声 —— 球已经在呼吸了 */
export const 提示档默认: 提示档 = '完成与异常';

/**
 * 纯函数: 这一档放不放行这一类事件。
 * **球的状态不经过这里** —— 设成「关闭」只是不出声, 悬浮球照常反映 编排中/出错/离线/剧终。
 */
export function 放行提示(档位: 提示档, kind: ToastType): boolean {
  const 异常类 = kind === 'warning' || kind === 'error';
  switch (档位) {
    case '全部':
      return true;
    case '完成与异常':
      return 异常类 || kind === 'success';
    case '仅异常':
      return 异常类;
    case '关闭':
      return false;
  }
}

let 当前档位: 提示档 = 提示档默认;

/** 设置 → 提示条 的唯一同步入口(读到的那一刻调用)。非法值忽略, 保持上一个好值。 */
export function 设提示档位(值: unknown): void {
  if ((提示档列表 as readonly string[]).includes(String(值))) 当前档位 = 值 as 提示档;
}
export function 取提示档位(): 提示档 {
  return 当前档位;
}

/** 面板配色还没送到弹窗时的兜底(深色主题，与主题.ts同源) */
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
  // 锚点 x,y 是球心: 贴球定位按直径的一半让开(球心 → 球边)
  球半径: 悬浮球直径 / 2,
  // 兜底位置 = 面板机制给球定的默认落点(右下角)
  兜底锚点: (视口宽, 视口高) => ({ x: 视口宽 - 60, y: 视口高 - 130 }),
  堆栈层序: 层序.提示条堆栈,
  // 闸门在出口处生效: 每次调用都读当前档位
  放行: type => 放行提示(当前档位, type),
  // 图纸 · 石墨外观：直角、克制阴影、1px 等宽边线 + 修订标记（带修订号的三角），不画左边彩条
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
