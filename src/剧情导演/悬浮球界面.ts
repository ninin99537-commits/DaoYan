import { useHost } from './host';
import { 清掉重复壳, 建壳卸载器 } from './壳去重';
import { pinia } from './pinia';
import { 层序, 悬浮球直径 } from './主题';
import 悬浮球界面 from './悬浮球界面.vue';
import { createApp } from 'vue';

const 壳的app = new WeakMap<Element, any>();
const SRCDOC = `<!DOCTYPE html><html><head><style>*,*::before,*::after{box-sizing:border-box;}html,body{margin:0;padding:0;height:100%;overflow:hidden;background:transparent;}body:focus,html:focus{outline:none;}</style></head><body></body></html>`;

function copyStylesTo(nestedDoc: Document) {
  const existing = new Set([...nestedDoc.head.querySelectorAll('style')].map(style => style.textContent));
  document.head.querySelectorAll('style').forEach(style => {
    const 文本 = style.textContent ?? '';
    if (!文本 || existing.has(文本)) return;
    // 原生扩展与酒馆共用同一个 document.head：只搬导演自己的样式，别把别的扩展/酒馆主题样式搬进面板 iframe。
    const 是导演样式 = style.id.startsWith('dj-') || 文本.includes('.dj-') || 文本.includes('djToast');
    if (是导演样式) nestedDoc.head.appendChild(style.cloneNode(true));
  });
}

$(() => {
  const app = createApp(悬浮球界面).use(pinia);
  if (!document.getElementById('dj-orb-force-style')) {
    const style = document.createElement('style');
    style.id = 'dj-orb-force-style';
    style.textContent = `
      iframe[script_id] { border: none !important; outline: none !important; box-shadow: none !important; background: transparent !important; }
      iframe[script_id]:focus, iframe[script_id]:focus-visible, iframe[script_id]:focus-within { outline: none !important; }`;
    document.head.appendChild(style);
  }
  清掉重复壳({
    兜底文档: document,
    scriptId: String(useHost().vars.scriptId()),
    卸载器: 建壳卸载器(壳的app),
  });
  const $app = $('<iframe>')
    .attr({ script_id: useHost().vars.scriptId(), frameborder: 0, tabindex: -1, srcdoc: SRCDOC })
    .css({
      position: 'fixed',
      left: '0px',
      top: '0px',
      width: `${悬浮球直径}px`,
      height: `${悬浮球直径}px`,
      border: 'none',
      outline: 'none',
      boxShadow: 'none',
      pointerEvents: 'none',
      zIndex: String(层序.球iframe),
    })
    .appendTo('body');
  $app.on('load', () => {
    const iframeEl = $app[0] as HTMLIFrameElement;
    const nestedDoc = iframeEl.contentDocument;
    if (!nestedDoc) return;
    copyStylesTo(nestedDoc);
    app.mount(nestedDoc.body);
    壳的app.set(iframeEl, app);
    iframeEl.style.pointerEvents = 'auto';
    window.setTimeout(() => copyStylesTo(nestedDoc), 300);
    window.setTimeout(() => copyStylesTo(nestedDoc), 1200);
  });
  $(window).on('pagehide', () => {
    app.unmount();
    $app.remove();
    const 文档们 = new Set<Document>([document]);
    try { if (window.parent !== window) 文档们.add(window.parent.document); } catch { /* 忽略跨域父文档 */ }
    for (const doc of 文档们) {
      try {
        doc.getElementById('dj-orb-force-style')?.remove();
        ['dj-toast-style', 'dj-toast-stack', 'dj-toast-anchor', 'dj-orb-tip'].forEach(id => doc.getElementById(id)?.remove());
      } catch { /* 忽略清理异常 */ }
    }
  });
});
