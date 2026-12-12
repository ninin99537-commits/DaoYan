export type 主题模式 = 'dark' | 'light';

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

const 共用令牌 = {
  innerGlow: 'none',
  slateStripe: 'none',
  paper: 'none',
  sheen: 'none',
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
  serif: "'FangSong', 'STFangsong', '仿宋', 'FangSong_GB2312', 'Songti SC', 'Noto Serif CJK SC', serif",
  body: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Segoe UI', system-ui, -apple-system, sans-serif",
  num: "ui-monospace, 'Cascadia Mono', 'JetBrains Mono', Consolas, monospace",
} as const;

const 深色专有 = {
  accent: '#f2b25c',
  accentStrong: '#e39d42',
  accentDeep: '#c9852f',
  accentSoft: 'rgba(242, 178, 92, 0.10)',
  accentLine: 'rgba(242, 178, 92, 0.50)',
  onAccent: '#1b1408',
  seal: '#ef7d6c',
  sealSoft: 'rgba(239, 125, 108, 0.09)',
  sealLine: 'rgba(239, 125, 108, 0.45)',
  gold: '#f2b25c',
  goldSoft: 'rgba(242, 178, 92, 0.10)',
  goldLine: 'rgba(242, 178, 92, 0.45)',
  good: '#7fcf9f',
  goodSoft: 'rgba(127, 207, 159, 0.09)',
  goodLine: 'rgba(127, 207, 159, 0.40)',
  inkStrong: '#f4f2ee',
  ink: '#eceae6',
  inkDim: '#b9b6b0',
  inkFaint: '#8e8b85',
  inkGhost: '#85827d',
  bg: '#101113',
  panel: '#151618',
  panelTop: '#1b1d20',
  raise: '#25282c',
  hover: '#2c3035',
  field: '#101113',
  listBg: '#1b1d20',
  line: 'rgba(255, 255, 255, 0.09)',
  lineStrong: 'rgba(255, 255, 255, 0.19)',
  orbBg: '#1b1d20',
  orbShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.05)',
  ctlTrack: '#2c3035',
  ctlFill: '#f2b25c',
  ctlKnob: '#f4f2ee',
  ctlOn: 'rgba(242, 178, 92, 0.22)',
  ctlOff: '#2c3035',
  focus: '#f2b25c',
  shadow: '0 26px 70px rgba(0, 0, 0, 0.62)',
} as const;

export const 深色 = {
  ...共用令牌,
  ...深色专有,
};

export type 主题Token = keyof typeof 深色;

const 白天专有: Record<Exclude<主题Token, keyof typeof 共用令牌>, string> = {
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
  orbBg: '#ffffff',
  orbShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.9)',
  ctlTrack: '#dedbd4',
  ctlFill: '#d99a2b',
  ctlKnob: '#ffffff',
  ctlOn: 'rgba(242, 178, 92, 0.25)',
  ctlOff: '#dedbd4',
  focus: '#b5761a',
  shadow: '0 24px 60px rgba(28, 24, 18, 0.20)',
};

export const 白天: Record<主题Token, string> = {
  ...共用令牌,
  ...白天专有,
};

export const 主题表: Record<主题模式, Record<主题Token, string>> = { dark: 深色, light: 白天 };

export interface 弹窗配色 {
  bg: string;
  border: string;
  text: string;
  accent: string;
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
