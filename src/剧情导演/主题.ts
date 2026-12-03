// 剧情导演 · 配色 / 几何 / 层序的唯一来源。
//
// 视觉方向「图纸 · 石墨」：
//   - 面板是导演案头的一张图纸：图签格、页签、留白分组，直角，不堆卡片；
//   - 唯一的强调笔迹是**荧光笔琥珀**（accent / gold）：主操作、「本幕已确定」、编排中；
//     危险 / 剧终 / 出错用**红笔**（seal），达成 / 运行用**松绿**（good），其余全是石墨与墨色；
//   - 排版：仿宋管标题与章节名（--dj-serif，工程制图的字）、无衬线管正文与控件（--dj-body）、
//     等宽管数字 / 楼层 / 代码（--dj-num）。
//
// 面板 CSS 变量由 取根变量() 生成（视图绑在 .dj-root 内联样式上）；
// 弹窗与气泡配色由 取弹窗配色() 生成；球直径与层序各只写这一处。
export type 主题模式 = 'dark' | 'light';

/** 悬浮球直径(px): 球宽高、锚点偏移、外层 iframe 尺寸、弹条贴球定位都用它（保持 40px 兼容悬浮球收纳插件） */
export const 悬浮球直径 = 40;

export const 层序 = {
  面板阴影: 2147482997,
  提示条堆栈: 2147482998,
  更新弹条: 2147482999,
  球iframe: 2147483000,
  面板根: 2147483000,
  球: 4,
  面板: 3,
} as const;

export const 层序变量: Record<'面板根' | '球' | '面板', string> = {
  面板根: '--dj-z-root',
  球: '--dj-z-orb',
  面板: '--dj-z-panel',
};

/**
 * 面板 token: 键 → 值; CSS 变量名 = `--dj-` + 驼峰转短横线。
 * 两套主题键名严格一致（由 TypeScript Record<主题Token, string> 强制校验）。
 *
 * 用法分工（改色时别混）：
 *   accent  = 荧光笔**实心块**（主按钮底、必演标签底、选区）→ 配 onAccent 文字
 *   gold    = 琥珀**文字 / 描边 / 细线**（深色下与 accent 同色；浅色下是压暗的琥珀，保证对比度）
 *   seal    = 红笔（危险 / 剧终 / 出错）· good = 松绿（已执行 / 运行中）
 */
export const 深色 = {
  // 荧光笔琥珀（实心块用 accent；暗底文字与描边用 gold）
  accent: '#f2b25c',
  accentStrong: '#e39d42',
  accentDeep: '#c9852f',
  accentSoft: 'rgba(242, 178, 92, 0.10)',
  accentLine: 'rgba(242, 178, 92, 0.50)',
  onAccent: '#1b1408',

  // 红笔：危险 / 剧终 / 数据异常
  seal: '#ef7d6c',
  sealSoft: 'rgba(239, 125, 108, 0.09)',
  sealLine: 'rgba(239, 125, 108, 0.45)',

  // 警告 / 平静：与荧光笔同源（琥珀），只靠「文字 vs 实心块」区分轻重
  gold: '#f2b25c',
  goldSoft: 'rgba(242, 178, 92, 0.10)',
  goldLine: 'rgba(242, 178, 92, 0.45)',

  // 松绿：已执行 / 运行中
  good: '#7fcf9f',
  goodSoft: 'rgba(127, 207, 159, 0.09)',
  goodLine: 'rgba(127, 207, 159, 0.40)',

  // 五档墨（全部满足 WCAG AA ≥4.5:1，包括占位与空态）
  inkStrong: '#f4f2ee',
  ink: '#eceae6',
  inkDim: '#b9b6b0',
  inkFaint: '#8e8b85',
  inkGhost: '#85827d',

  // 石墨表面：靠明度阶梯分层，不靠阴影
  bg: '#101113',
  panel: '#151618',
  panelTop: '#1b1d20',
  raise: '#25282c',
  hover: '#2c3035',
  field: '#101113',
  listBg: '#1b1d20',

  // 结构线（面板自身的内高光不再用）
  line: 'rgba(255, 255, 255, 0.09)',
  lineStrong: 'rgba(255, 255, 255, 0.19)',
  innerGlow: 'none',

  // 球体：平涂 + 1px 环（环与张力弧都画在 40×40 圆内）
  orbBg: '#1b1d20',
  orbShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.05)',
  slateStripe: 'none',
  paper: 'none',
  sheen: 'none',

  // 自绘控件层令牌
  ctlTrack: '#2c3035',
  ctlFill: '#f2b25c',
  ctlKnob: '#f4f2ee',
  ctlOn: 'rgba(242, 178, 92, 0.22)',
  ctlOff: '#2c3035',
  focus: '#f2b25c',

  // 投影（挂在父文档独立阴影层）
  shadow: '0 26px 70px rgba(0, 0, 0, 0.62)',

  // 直角体系（球仍是 40×40 的圆）与 4px 栅格间距
  radius: '0px',
  radiusSm: '0px',
  radiusMd: '0px',
  radiusLg: '0px',
  radiusPill: '0px',
  s1: '4px',
  s2: '8px',
  s3: '12px',
  s4: '16px',
  s6: '24px',

  // 本地三字栈（仿宋 = 工程制图用字，只给标题与章节名）
  serif: "'FangSong', 'STFangsong', '仿宋', 'FangSong_GB2312', 'Songti SC', 'Noto Serif CJK SC', serif",
  body: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Segoe UI', system-ui, -apple-system, sans-serif",
  num: "ui-monospace, 'Cascadia Mono', 'JetBrains Mono', Consolas, monospace",
};

export type 主题Token = keyof typeof 深色;

/** 白天主题：暖灰白纸 + 石墨墨色；琥珀压暗成可读的文字色，实心块仍是亮琥珀 */
export const 白天: Record<主题Token, string> = {
  accent: '#ffd98a',
  accentStrong: '#f5c869',
  accentDeep: '#e9b44f',
  accentSoft: '#fff1cf',
  accentLine: 'rgba(150, 100, 10, 0.45)',
  onAccent: '#1c1b19',

  seal: '#b8381f',
  sealSoft: '#fbeae5',
  sealLine: 'rgba(184, 56, 31, 0.40)',

  gold: '#8a5a10',
  goldSoft: '#fff1cf',
  goldLine: 'rgba(150, 100, 10, 0.45)',

  good: '#2a7a55',
  goodSoft: '#e4f3ea',
  goodLine: 'rgba(42, 122, 85, 0.35)',

  inkStrong: '#141311',
  ink: '#1c1b19',
  inkDim: '#4a4844',
  inkFaint: '#6b6862',
  inkGhost: '#6b6862',

  bg: '#ffffff',
  panel: '#f4f3f0',
  panelTop: '#ffffff',
  raise: '#e9e7e2',
  hover: '#e2dfd9',
  field: '#ffffff',
  listBg: '#ffffff',

  line: 'rgba(24, 22, 18, 0.10)',
  lineStrong: 'rgba(24, 22, 18, 0.22)',
  innerGlow: 'none',

  orbBg: '#ffffff',
  orbShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.9)',
  slateStripe: 'none',
  paper: 'none',
  sheen: 'none',

  ctlTrack: '#dedbd4',
  ctlFill: '#d99a2b',
  ctlKnob: '#ffffff',
  ctlOn: 'rgba(242, 178, 92, 0.25)',
  ctlOff: '#dedbd4',
  focus: '#b5761a',

  shadow: '0 24px 60px rgba(28, 24, 18, 0.20)',

  radius: '0px',
  radiusSm: '0px',
  radiusMd: '0px',
  radiusLg: '0px',
  radiusPill: '0px',
  s1: '4px',
  s2: '8px',
  s3: '12px',
  s4: '16px',
  s6: '24px',

  serif: 深色.serif,
  body: 深色.body,
  num: 深色.num,
};

export const 主题表: Record<主题模式, Record<主题Token, string>> = { dark: 深色, light: 白天 };

export interface 弹窗配色 {
  bg: string;
  border: string;
  text: string;
  accent: string;
  /** 修订标记实心三角里的数字色（荧光笔 / 红笔底上的字） */
  onAccent: string;
  errorBg: string;
  errorBorder: string;
  errorText: string;
}

export const 弹窗变量: Record<keyof 弹窗配色, string> = {
  bg: '--dj-toast-bg',
  border: '--dj-toast-border',
  text: '--dj-toast-text',
  accent: '--dj-toast-accent',
  onAccent: '--dj-toast-on-accent',
  errorBg: '--dj-toast-error-bg',
  errorBorder: '--dj-toast-error-border',
  errorText: '--dj-toast-error-text',
};

const 弹窗专有: Record<主题模式, { errorBg: string; errorText: string }> = {
  dark: { errorBg: '#2a1a17', errorText: '#ffd9d2' },
  light: { errorBg: '#fbeae5', errorText: '#8c2c20' },
};

export function 取弹窗配色(mode: 主题模式): 弹窗配色 {
  const token = 主题表[mode] ?? 深色;
  const 专有 = 弹窗专有[mode] ?? 弹窗专有.dark;
  return {
    bg: token.panelTop,
    border: token.lineStrong,
    text: token.ink,
    accent: token.accent,
    onAccent: token.onAccent,
    errorBg: 专有.errorBg,
    errorBorder: token.seal,
    errorText: 专有.errorText,
  };
}

export const 弹窗兜底配色 = 取弹窗配色('dark');

function 变量名(token: string): string {
  return `--dj-${token.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`)}`;
}

export function 取主题变量(mode: 主题模式): Record<string, string> {
  const 结果: Record<string, string> = {};
  for (const [token, value] of Object.entries(主题表[mode])) 结果[变量名(token)] = value;
  return 结果;
}

export function 取根变量(mode: 主题模式): Record<string, string> {
  return {
    ...取主题变量(mode),
    '--dj-orb-size': `${悬浮球直径}px`,
    [层序变量.面板根]: String(层序.面板根),
    [层序变量.球]: String(层序.球),
    [层序变量.面板]: String(层序.面板),
  };
}
