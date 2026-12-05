// 剧情导演 · 悬浮球旁提示条: 贴球出现, 图纸·石墨主题联动, 三档事件闸门(全量/精简/无)。
//
// 可观测性: **事件用条(短暂、可关), 状态用球(常驻、安静)**。三档闸门设在 `showToast` 出口，
// 所有调用点自动受同一档管; 同时无论是否拦截都会通过 `通知状态` 把摘要沉淀给悬浮球。
// 渲染机制(DOM 结构 / 堆叠 / 贴球定位 / 计时退场 / 面板开合抑制)在 共用/提示条.ts。
import { 建提示条, 提示条模式列表, 提示条模式默认, 放行提示条 } from '../共用/提示条';
import type { ToastType, 提示条模式, 提示条状态事件, 配色键 } from '../共用/提示条';
import { 层序, 弹窗兜底配色, 弹窗变量, 悬浮球直径, 深色 } from './主题';

export type { ToastType, 提示条状态事件 };

/** 提示条档位(设置页 `导演.提示条` 的取值; schema.ts 直接引用这份常量) */
export const 提示档列表 = 提示条模式列表;
export type 提示档 = 提示条模式;
/** 默认「全量」: 显示全部提示条与更新中弹条; 手机端想省屏幕可切「精简」或「无」 */
export const 提示档默认: 提示档 = 提示条模式默认;

/** 旧四档 → 新三档的无损迁移表(用于 schema preprocess 与运行时兼容) */
export const 旧提示档映射: Record<string, 提示档> = {
  全部: '全量',
  完成与异常: '全量',
  仅异常: '精简',
  关闭: '无',
};

/** 将旧四档名映射为新三档名; 未知值原样返回(交给 zod 校验拦截脏值) */
export function 迁移旧提示档(值: unknown): unknown {
  if (typeof 值 === 'string' && 值 in 旧提示档映射) return 旧提示档映射[值];
  return 值;
}

/**
 * 纯函数: 这一档放不放行这一类事件。
 * **球的状态不经过这里** —— 设成「无」只是不出声, 悬浮球照常反映 编排中/出错/离线/剧终。
 */
export function 放行提示(档位: 提示档, kind: ToastType): boolean {
  return 放行提示条(档位, kind);
}

let 当前档位: 提示档 = 提示档默认;

/** 设置 → 提示条 的唯一同步入口(读到的那一刻调用)。非法值忽略, 保持上一个好值。 */
export function 设提示档位(值: unknown): void {
  const 规范 = 迁移旧提示档(值);
  if ((提示档列表 as readonly string[]).includes(String(规范))) 当前档位 = 规范 as 提示档;
}
export function 取提示档位(): 提示档 {
  return 当前档位;
}

type 状态监听 = (事件: 提示条状态事件 | null) => void;
const 状态监听们 = new Set<状态监听>();
/** 供悬浮球订阅提示条事件(无论是否被档位拦截，都会收到摘要以更新球态) */
export function 订阅提示条状态(监听: 状态监听): () => void {
  状态监听们.add(监听);
  return () => 状态监听们.delete(监听);
}
/** 切聊天/删楼时重置悬浮球上的临时提示态 */
export function 重置提示条状态(): void {
  for (const 监听 of 状态监听们) {
    try {
      监听(null);
    } catch {
      // 忽略单个监听异常
    }
  }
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
  通知状态: 事件 => {
    for (const 监听 of 状态监听们) {
      try {
        监听(事件);
      } catch {
        // 单个监听异常不影响提示条本身
      }
    }
  },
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
