// 剧情导演 · 悬浮球的信息气泡：**挂在父页面 DOM**，与 `toast.ts` 同机制。
//
// 悬浮球自己的 iframe 只有 40×40 且会被 clip-path 裁成"球 ∪ 面板"的并集，
// 因此气泡挂在父文档中，紧贴真实球心（含被收纳插件搬走后的位置）弹出。
// 外观：图纸上的引出标注 —— 直角细框，站在球**上方**（提示条贴在球左侧，两边不打架），
// 一根引线垂到球顶；上方放不下就翻到球下方，引线跟着朝上。
import { 悬浮球直径, 弹窗兜底配色, 弹窗变量, 深色 } from './主题';

const 气泡ID = 'dj-orb-tip';
const 内容ID = 'dj-orb-tip-body';
const 引线ID = 'dj-orb-tip-lead';
const 端点ID = 'dj-orb-tip-dot';
const 与球间距 = 12;

function 父文档(): Document | null {
  try {
    return window.parent !== window ? window.parent.document : null;
  } catch {
    return null;
  }
}

/**
 * 取球心（父页面视口坐标）。优先用调用方传进来的实时球心（`面板机制` 的贴球锚点），
 * 没传时退回 toast 锚点，最后退回右下角。
 */
function 锚点坐标(doc: Document, 实时球心?: { x: number; y: number }): { x: number; y: number } {
  if (实时球心 && Number.isFinite(实时球心.x) && Number.isFinite(实时球心.y) && 实时球心.x > 0 && 实时球心.y > 0) return 实时球心;
  const 标记 = doc.getElementById('dj-toast-anchor');
  if (标记) {
    const x = Number(标记.getAttribute('data-x'));
    const y = Number(标记.getAttribute('data-y'));
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
  }
  const win = doc.defaultView;
  return { x: (win?.innerWidth ?? 1080) - 60, y: (win?.innerHeight ?? 720) - 130 };
}

function 确保气泡(doc: Document): HTMLElement {
  let 气泡 = doc.getElementById(气泡ID);
  if (!气泡) {
    气泡 = doc.createElement('div');
    气泡.id = 气泡ID;
    气泡.setAttribute('role', 'tooltip');
    气泡.style.cssText = [
      'position:fixed',
      'left:0',
      'top:0',
      'max-width:264px',
      'padding:8px 11px 9px',
      'border-radius:0',
      `border:1px solid var(${弹窗变量.border},${弹窗兜底配色.border})`,
      `background:var(${弹窗变量.bg},${弹窗兜底配色.bg})`,
      `color:var(${弹窗变量.text},${弹窗兜底配色.text})`,
      `font:12px/1.6 ${深色.body}`,
      'box-shadow:0 10px 26px rgba(0,0,0,.24)',
      'pointer-events:none',
      'opacity:0',
      'transform:translateY(3px)',
      'transition:opacity .15s ease,transform .15s ease',
      'z-index:2147482998',
      'white-space:pre-wrap',
      'word-break:break-word',
      'font-variant-numeric:tabular-nums',
    ].join(';');
    const 内容 = doc.createElement('div');
    内容.id = 内容ID;
    const 引线 = doc.createElement('i');
    引线.id = 引线ID;
    引线.style.cssText =
      `position:absolute;right:19.5px;top:100%;width:1px;height:${与球间距}px;` +
      `background:var(${弹窗变量.border},${弹窗兜底配色.border});`;
    const 端点 = doc.createElement('b');
    端点.id = 端点ID;
    端点.style.cssText =
      `position:absolute;right:17.5px;top:calc(100% + ${与球间距 - 2}px);width:5px;height:5px;border-radius:50%;` +
      `background:var(${弹窗变量.border},${弹窗兜底配色.border});`;
    气泡.append(内容, 引线, 端点);
    doc.body.appendChild(气泡);
  }
  return 气泡;
}

/** 把父页面那份弹窗主题色搬到气泡上（暗/亮主题自动跟随面板） */
function 同步主题色(doc: Document, 气泡: HTMLElement): void {
  const 栈 = doc.getElementById('dj-toast-stack') as HTMLElement | null;
  if (!栈) return;
  for (const 名 of [弹窗变量.bg, 弹窗变量.border, 弹窗变量.text, 弹窗变量.accent]) {
    const 值 = 栈.style.getPropertyValue(名);
    if (值) 气泡.style.setProperty(名, 值);
  }
}

/** 贴球显示。首句高亮（用「：」或换行拆出状态头），辅助信息降柔和。 */
export function 显示气泡(文本: string, 球心?: { x: number; y: number }): void {
  const doc = 父文档();
  if (!doc) return;
  const 气泡 = 确保气泡(doc);
  同步主题色(doc, 气泡);

  const 原文 = String(文本 ?? '').trim();
  let 头 = 原文;
  let 细 = '';
  const 换行位 = 原文.indexOf('\n');
  if (换行位 >= 0) {
    头 = 原文.slice(0, 换行位);
    细 = 原文.slice(换行位 + 1);
  } else {
    const 冒号位 = 原文.indexOf('：');
    if (冒号位 > 0) {
      头 = 原文.slice(0, 冒号位);
      细 = 原文.slice(冒号位 + 1);
    }
  }

  const 标题行 = doc.createElement('div');
  标题行.style.cssText = 'font-weight:600;';
  标题行.textContent = 头;

  const 节点们: Node[] = [标题行];
  if (细) {
    const 说明 = doc.createElement('div');
    说明.style.cssText = 'opacity:.82;font-size:11.5px;line-height:1.6;margin-top:1px;';
    说明.textContent = 细;
    节点们.push(说明);
  }
  const 内容 = doc.getElementById(内容ID) ?? 气泡;
  内容.replaceChildren(...节点们);

  const win = doc.defaultView;
  const { x, y } = 锚点坐标(doc, 球心);
  const 球右 = x + 悬浮球直径 / 2;
  const 球顶 = y - 悬浮球直径 / 2;
  const 球底 = y + 悬浮球直径 / 2;
  const 宽 = 气泡.offsetWidth || 210;
  const 高 = 气泡.offsetHeight || 48;
  // 右对齐球的右缘（引线正好垂到球心），越界收进视口
  let left = 球右 - 宽;
  left = Math.min(Math.max(left, 8), Math.max(8, (win?.innerWidth ?? 1080) - 宽 - 8));
  // 默认站在球上方；上方放不下就翻到球下方
  let top = 球顶 - 与球间距 - 高;
  const 朝下 = top < 8;
  if (朝下) top = 球底 + 与球间距;
  top = Math.min(Math.max(top, 8), Math.max(8, (win?.innerHeight ?? 720) - 高 - 8));
  气泡.style.left = `${Math.round(left)}px`;
  气泡.style.top = `${Math.round(top)}px`;
  // 引线与端点跟着朝向走
  const 引线 = doc.getElementById(引线ID) as HTMLElement | null;
  const 端点 = doc.getElementById(端点ID) as HTMLElement | null;
  if (引线) {
    引线.style.top = 朝下 ? 'auto' : '100%';
    引线.style.bottom = 朝下 ? '100%' : 'auto';
  }
  if (端点) {
    端点.style.top = 朝下 ? 'auto' : `calc(100% + ${与球间距 - 2}px)`;
    端点.style.bottom = 朝下 ? `calc(100% + ${与球间距 - 2}px)` : 'auto';
  }
  气泡.style.opacity = '1';
  气泡.style.transform = 'translateY(0)';
}

export function 藏气泡(): void {
  const doc = 父文档();
  if (!doc) return;
  const 气泡 = doc.getElementById(气泡ID);
  if (气泡) {
    (气泡 as HTMLElement).style.opacity = '0';
    (气泡 as HTMLElement).style.transform = 'translateY(3px)';
  }
}
