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
    if (style.textContent && !existing.has(style.textContent)) {
      nestedDoc.head.appendChild(style.cloneNode(true));
    }
  });
}

$(() => {
  const app = createApp(悬浮球界面).use(pinia);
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
  const styleCopyTimers: Array<ReturnType<typeof window.setTimeout>> = [];
  const clearStyleCopyTimers = () => {
    while (styleCopyTimers.length > 0) window.clearTimeout(styleCopyTimers.pop());
  };
  let mountedDoc: Document | null = null;
  $app.on('load', () => {
    const iframeEl = $app[0] as HTMLIFrameElement;
    const nestedDoc = iframeEl.contentDocument;
    if (!nestedDoc) return;
    mountedDoc = nestedDoc;
    if (!nestedDoc.getElementById('dj-orb-force-style')) {
      const style = nestedDoc.createElement('style');
      style.id = 'dj-orb-force-style';
      style.textContent = 'html,body{border:none!important;outline:none!important;box-shadow:none!important;background:transparent!important;}';
      nestedDoc.head.appendChild(style);
    }
    copyStylesTo(nestedDoc);
    app.mount(nestedDoc.body);
    壳的app.set(iframeEl, app);
    iframeEl.style.pointerEvents = 'auto';
    clearStyleCopyTimers();
    styleCopyTimers.push(
      window.setTimeout(() => copyStylesTo(nestedDoc), 300),
      window.setTimeout(() => copyStylesTo(nestedDoc), 1200),
    );
  });
  $(window).on('pagehide', () => {
    clearStyleCopyTimers();
    app.unmount();
    $app.remove();
    mountedDoc?.getElementById('dj-orb-force-style')?.remove();
    document.getElementById('dj-orb-force-style')?.remove();
    try {
      const pdoc = window.parent !== window ? window.parent.document : null;
      if (pdoc) {
        ['dj-toast-style', 'dj-toast-stack', 'dj-toast-anchor', 'dj-orb-tip', 'dj-pill-style', '剧情导演_更新弹条'].forEach(id => pdoc.getElementById(id)?.remove());
      }
    } catch { /* ignore */ }
  });
});
