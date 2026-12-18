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
    引线.style.cssText = `position:absolute;left:50%;top:100%;width:1px;height:${与球间距}px;background:var(${弹窗变量.border},${弹窗兜底配色.border});`;
    const 端点 = doc.createElement('b');
    端点.id = 端点ID;
    端点.style.cssText = `position:absolute;left:50%;top:calc(100% + ${与球间距 - 2}px);width:5px;height:5px;border-radius:50%;background:var(${弹窗变量.border},${弹窗兜底配色.border});`;
    气泡.append(内容, 引线, 端点);
    doc.body.appendChild(气泡);
  }
  return 气泡;
}

function 拆首句(原文: string): { 头: string; 细: string } {
  for (const 分隔 of ['\n', '：']) {
    const 位 = 原文.indexOf(分隔);
    if (位 > 0 || (分隔 === '\n' && 位 >= 0)) {
      return { 头: 原文.slice(0, 位), 细: 原文.slice(位 + 1) };
    }
  }
  return { 头: 原文, 细: '' };
}

export function 显示气泡(文本: string, 球心?: { x: number; y: number }): void {
  const doc = 父文档();
  if (!doc) return;
  const 气泡 = 确保气泡(doc);
  const 栈 = doc.getElementById('dj-toast-stack') as HTMLElement | null;
  if (栈) {
    for (const 名 of [弹窗变量.bg, 弹窗变量.border, 弹窗变量.text, 弹窗变量.accent]) {
      const 值 = 栈.style.getPropertyValue(名);
      if (值) 气泡.style.setProperty(名, 值);
    }
  }

  const { 头, 细 } = 拆首句(String(文本 ?? '').trim());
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
  气泡.style.left = '0px'; 气泡.style.top = '0px';
  const 宽 = 气泡.offsetWidth || 210;
  const 高 = 气泡.offsetHeight || 48;
  const left = Math.min(Math.max(球右 - 宽, 8), Math.max(8, (win?.innerWidth ?? 1080) - 宽 - 8));
  let top = 球顶 - 与球间距 - 高;
  const 朝下 = top < 8;
  if (朝下) top = 球底 + 与球间距;
  top = Math.min(Math.max(top, 8), Math.max(8, (win?.innerHeight ?? 720) - 高 - 8));
  气泡.style.left = `${Math.round(left)}px`;
  气泡.style.top = `${Math.round(top)}px`;
  const 引线左 = Math.min(Math.max(Math.round(x - left), 8), Math.max(8, 宽 - 8));
  const 引线 = doc.getElementById(引线ID) as HTMLElement | null;
  const 端点 = doc.getElementById(端点ID) as HTMLElement | null;
  if (引线) {
    引线.style.left = `${引线左 - 0.5}px`;
    引线.style.top = 朝下 ? 'auto' : '100%';
    引线.style.bottom = 朝下 ? '100%' : 'auto';
  }
  if (端点) {
    端点.style.left = `${引线左 - 2.5}px`;
    端点.style.top = 朝下 ? 'auto' : `calc(100% + ${与球间距 - 2}px)`;
    端点.style.bottom = 朝下 ? `calc(100% + ${与球间距 - 2}px)` : 'auto';
  }
  气泡.style.opacity = '1';
  气泡.style.transform = 'translateY(0)';
}

export function 藏气泡(): void {
  const doc = 父文档();
  if (!doc) return;
  const 气泡 = doc.getElementById(气泡ID) as HTMLElement | null;
  if (气泡) {
    气泡.style.opacity = '0';
    气泡.style.transform = 'translateY(3px)';
  }
}
