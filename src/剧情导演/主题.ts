// 剧情导演 · 配色 / 几何 / 层序的唯一来源。
//
// 视觉方向「剧场暗房 · Rehearsal Slate」：
//   - 暗色：暖炭黑片场监视台（#131317 / #1a1a20 / #22222a）+ 柔和暖白正文（#f0ede6）+
//           片场朱红强调（#d95d4c，仅用于必演、录制、主操作与危险态）+ 暖琥珀预警 + 松石绿运行态；
//   - 亮色：暖素白片场手记（#f4f1ea / #fbfaf7 / #eeeae1）+ 深炭墨正文（#1f1e1c）+ 压暗朱红（#c24636）；
//   - 排版：衬线管章回标题与大号数字（--dj-serif）、无衬线管正文与控件（--dj-body）、等宽管场次/楼层/代码（--dj-num）。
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
 */
export const 深色 = {
  // 主强调与录制/必演/危险朱红（accent 用于实心按钮底满足 AA ≥5.1:1；seal/accentStrong 用于暗底文字与描边 ≥5.6:1）
  accent: '#b94435',
  accentStrong: '#a2392b',
  accentDeep: '#943124',
  accentSoft: 'rgba(234, 118, 103, 0.14)',
  accentLine: 'rgba(234, 118, 103, 0.40)',
  onAccent: '#fffaf7',
  seal: '#ea7667',
  sealSoft: 'rgba(234, 118, 103, 0.14)',
  sealLine: 'rgba(234, 118, 103, 0.38)',

  // 语义色：暖琥珀预警 / 松石绿运行
  gold: '#e4b15b',
  goldSoft: 'rgba(228, 177, 91, 0.14)',
  goldLine: 'rgba(228, 177, 91, 0.38)',
  good: '#64c49c',
  goodSoft: 'rgba(100, 196, 156, 0.14)',
  goodLine: 'rgba(100, 196, 156, 0.36)',

  // 五档暖炭墨文字（全部满足 WCAG AA ≥4.5:1，包括占位与空态）
  inkStrong: '#f7f4ed',
  ink: '#e8e4dc',
  inkDim: '#b4afa7',
  inkFaint: '#9e9990',
  inkGhost: '#918c83',

  // 四档暗房层级表面（无纸纹噪点，靠明度阶梯与 1px 细线区分）
  bg: '#111115',
  panel: '#15151a',
  panelTop: '#1a1a20',
  raise: '#1c1c23',
  hover: '#25252e',
  field: '#101014',
  listBg: '#1e1e26',

  // 结构线与微弱内高光
  line: 'rgba(244, 238, 228, 0.09)',
  lineStrong: 'rgba(244, 238, 228, 0.18)',
  innerGlow: 'rgba(255, 250, 242, 0.06)',

  // 球体材质与场记标尺纹理
  orbBg: 'radial-gradient(circle at 30% 24%, #2c2c36 0%, #17171d 76%)',
  orbShadow: 'inset 0 1px 0 rgba(255, 250, 242, 0.16), inset 0 -6px 12px rgba(0, 0, 0, 0.45)',
  slateStripe: 'repeating-linear-gradient(-45deg, rgba(244, 238, 228, 0.16) 0 8px, transparent 8px 18px)',
  paper: 'none',
  sheen: 'radial-gradient(120% 120% at 30% 22%, rgba(255, 250, 242, 0.14), rgba(255, 250, 242, 0) 56%)',

  // 自绘控件层令牌
  ctlTrack: '#2b2b34',
  ctlFill: '#ea7667',
  ctlKnob: '#faf7f0',
  ctlOn: 'rgba(234, 118, 103, 0.22)',
  ctlOff: '#272730',
  focus: '#ea7667',

  // 投影（挂在父文档独立阴影层）
  shadow: '0 28px 72px rgba(0, 0, 0, 0.62)',

  // 圆角体系与 4px 栅格间距
  radius: '8px',
  radiusSm: '6px',
  radiusMd: '11px',
  radiusLg: '15px',
  radiusPill: '999px',
  s1: '4px',
  s2: '8px',
  s3: '12px',
  s4: '16px',
  s6: '24px',

  // 本地三字栈
  serif: "'Source Han Serif SC', 'Noto Serif SC', 'STZhongsong', 'Songti SC', Georgia, serif",
  body: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Segoe UI', system-ui, -apple-system, sans-serif",
  num: "ui-monospace, 'Cascadia Mono', 'JetBrains Mono', Consolas, monospace",
};

export type 主题Token = keyof typeof 深色;

/** 白天主题：暖素白片场手记，所有实心底/状态字均做对比度校正（≥4.5:1） */
export const 白天: Record<主题Token, string> = {
  accent: '#b83f30',
  accentStrong: '#9f3326',
  accentDeep: '#cc4e3e',
  accentSoft: 'rgba(184, 63, 48, 0.10)',
  accentLine: 'rgba(184, 63, 48, 0.34)',
  onAccent: '#fffaf7',
  seal: '#b83f30',
  sealSoft: 'rgba(184, 63, 48, 0.10)',
  sealLine: 'rgba(184, 63, 48, 0.34)',

  gold: '#8a5c12',
  goldSoft: 'rgba(138, 92, 18, 0.11)',
  goldLine: 'rgba(138, 92, 18, 0.34)',
  good: '#237253',
  goodSoft: 'rgba(35, 114, 83, 0.11)',
  goodLine: 'rgba(35, 114, 83, 0.32)',

  inkStrong: '#191816',
  ink: '#2b2926',
  inkDim: '#524e47',
  inkFaint: '#5f5b53',
  inkGhost: '#666159',

  bg: '#efece5',
  panel: '#f9f8f4',
  panelTop: '#f3f0e9',
  raise: '#ffffff',
  hover: '#eae6dd',
  field: '#ffffff',
  listBg: '#ffffff',

  line: 'rgba(32, 28, 22, 0.10)',
  lineStrong: 'rgba(32, 28, 22, 0.20)',
  innerGlow: 'rgba(255, 255, 255, 0.88)',

  orbBg: 'radial-gradient(circle at 30% 24%, #ffffff 0%, #ebe6dc 78%)',
  orbShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.95), inset 0 -4px 10px rgba(32, 28, 22, 0.08)',
  slateStripe: 'repeating-linear-gradient(-45deg, rgba(32, 28, 22, 0.12) 0 8px, transparent 8px 18px)',
  paper: 'none',
  sheen: 'radial-gradient(120% 120% at 30% 22%, rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0) 56%)',

  ctlTrack: '#ded9ce',
  ctlFill: '#b83f30',
  ctlKnob: '#ffffff',
  ctlOn: 'rgba(184, 63, 48, 0.18)',
  ctlOff: '#e2ddd2',
  focus: '#b83f30',

  shadow: '0 22px 54px rgba(28, 24, 18, 0.18)',

  radius: '8px',
  radiusSm: '6px',
  radiusMd: '11px',
  radiusLg: '15px',
  radiusPill: '999px',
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
  errorBg: string;
  errorBorder: string;
  errorText: string;
}

export const 弹窗变量: Record<keyof 弹窗配色, string> = {
  bg: '--dj-toast-bg',
  border: '--dj-toast-border',
  text: '--dj-toast-text',
  accent: '--dj-toast-accent',
  errorBg: '--dj-toast-error-bg',
  errorBorder: '--dj-toast-error-border',
  errorText: '--dj-toast-error-text',
};

const 弹窗专有: Record<主题模式, { errorBg: string; errorText: string }> = {
  dark: { errorBg: '#261718', errorText: '#ffe2dd' },
  light: { errorBg: '#fcf0ee', errorText: '#8c2c20' },
};

export function 取弹窗配色(mode: 主题模式): 弹窗配色 {
  const token = 主题表[mode] ?? 深色;
  const 专有 = 弹窗专有[mode] ?? 弹窗专有.dark;
  return {
    bg: token.panelTop,
    border: token.lineStrong,
    text: token.ink,
    accent: token.accent,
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
