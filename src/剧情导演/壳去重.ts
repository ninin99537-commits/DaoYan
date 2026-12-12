// 剧情导演 · 壳 iframe 去重（独立可测模块）

export function 清掉同id壳(doc: Document, id: string, 卸载?: (元素: any) => void): number {
  const 旧壳 = Array.from(doc.querySelectorAll('iframe[script_id]')).filter(
    (元素: any) => String(元素?.getAttribute?.('script_id') ?? '') === id,
  ) as any[];
  for (const 元素 of 旧壳) {
    try {
      卸载?.(元素);
    } catch (error) {
      console.warn('[剧情导演] 卸载旧壳内的 app 失败（继续拆 DOM）:', error);
    }
    元素?.remove?.();
  }
  if (旧壳.length > 0) console.warn(`[剧情导演] 发现 ${旧壳.length} 个同 id 的旧壳 iframe（重复加载）→ 已卸载并拆掉`);
  return 旧壳.length;
}

export function 建壳卸载器(壳的app: WeakMap<any, any>): (元素: any) => void {
  return (元素: any) => {
    const 旧app = 壳的app.get(元素);
    if (!旧app) return;
    try {
      旧app.unmount();
    } catch {
      // 忽略
    }
    壳的app.delete(元素);
  };
}

export function 取壳文档(找body: () => any, 兜底: Document): Document {
  try {
    const 体 = 找body();
    return (体 && 体.ownerDocument) || 兜底;
  } catch {
    return 兜底;
  }
}

export function 默认找body(): any {
  const jq = (globalThis as any).$;
  return typeof jq === 'function' ? jq('body')[0] : undefined;
}

export function 取壳文档并报告(找body: () => any, 兜底: Document): { 文档: Document; 用了兜底: boolean } {
  try {
    const 体 = 找body();
    if (体 && 体.ownerDocument) return { 文档: 体.ownerDocument, 用了兜底: false };
  } catch (error) {
    console.warn('[剧情导演] 取父文档 body 失败（会退回脚本自己的文档, 去重可能失效）:', error);
    return { 文档: 兜底, 用了兜底: true };
  }
  return { 文档: 兜底, 用了兜底: true };
}

export function 清掉重复壳(参数: {
  找body?: () => any;
  兜底文档: Document;
  scriptId: string;
  卸载器?: (元素: any) => void;
}): { 拆了: number; 用了哪个文档: Document; 用了兜底: boolean } {
  const 取 = 取壳文档并报告(参数.找body ?? 默认找body, 参数.兜底文档);
  if (取.用了兜底) {
    console.warn('[剧情导演] 壳去重用的是**脚本自己的文档**（不是父文档）—— 真机上去重会命中 0, 等于没生效');
  }
  const 拆了 = 清掉同id壳(取.文档, 参数.scriptId, 参数.卸载器);
  return { 拆了, 用了哪个文档: 取.文档, 用了兜底: 取.用了兜底 };
}
