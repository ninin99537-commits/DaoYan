// 剧情导演 · 世界书激活与求值读取（复用主 AI 激活机制与内置兜底）
import { useHost } from './host';
import { 取EJS模板环境, 组装求值上下文, 收集表格名, 求值条目文本, type 求值环境 } from '../共用/条目求值';
import { 命中排除, 条目标签, 排除说明, 是别的插件条目, 是某家的条目 } from '../共用/世界书排除';
import { 候选世界书, 是索引条目, 是纪要条目, 是包裹条目, 纪要标题前缀 } from './记忆检索';

const 默认模板重试等待毫秒 = [500, 1000, 1500] as const;

function 取消错误(): Error { const e = Error('本轮已取消，中止世界书读取'); e.name = 'AbortError'; return e; }

async function 等或取消(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw 取消错误();
  if (!(ms > 0)) return;
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => { clearTimeout(timer); reject(取消错误()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
  if (signal?.aborted) throw 取消错误();
}

function 关键词命中(text: string, key: unknown): boolean {
  if (key instanceof RegExp) { try { return key.test(text); } catch { return false; } }
  const 词 = String(key ?? '').trim();
  if (!词) return false;
  const 正则 = /^\/(.+)\/([a-z]*)$/i.exec(词);
  if (正则) { try { return new RegExp(正则[1], 正则[2]).test(text); } catch { /* ignore */ } }
  return text.toLowerCase().includes(词.toLowerCase());
}

function 提取关键词列表(entry: any): unknown[] {
  const out: unknown[] = [];
  const 追加 = (val: unknown) => {
    if (val === undefined || val === null) return;
    if (Array.isArray(val)) val.forEach(追加);
    else out.push(val);
  };
  追加(entry?.strategy?.keys);
  追加(entry?.key);
  return out;
}

async function 内置激活(name: string, scanText: string): Promise<any[]> {
  let entries: any[];
  try {
    entries = (await useHost().worldbook.entries(name)) || [];
  } catch {
    return [];
  }
  return entries.filter(entry => {
    if (!entry || entry.disable === true || entry.enabled === false || !entry.content) return false;
    const 类型 = entry.strategy?.type;
    if (类型 === 'vectorized') return false;
    return 类型 === 'constant' || entry.constant === true || 提取关键词列表(entry).some(key => 关键词命中(scanText, key));
  });
}

function 是ACU纪要相关(entry: any): boolean {
  if (是索引条目(entry) || 是纪要条目(entry)) return true;
  if (!是包裹条目(entry)) return false;
  return [entry?.name, entry?.comment].some(x => String(x ?? '').trim().startsWith(纪要标题前缀));
}

function 导演求值环境(): 求值环境 {
  return {
    文案: {
      名字: '剧情导演',
      缺表: (缺失, 可用) => `[剧情导演] 世界书 <if cell:> 引用的表未找到: ${缺失}(可用表: ${可用 || '(无)'})`,
      查值失败: (原因, 表名, 行名, 列名, 表头) => `[剧情导演] <if cell:> 查值失败(${原因}): ${表名}/${行名}/${列名}\n  该表实际表头: ${表头}`,
      环境初始化失败: error =>
        `[剧情导演] EjsTemplate(提示词模板语法插件)环境初始化失败, 本轮读不到世界书(条目激活也靠它): ${
          error instanceof Error ? error.message : String(error)
        }`,
    },
    取ACU表格: () => useHost().acu.tables(),
    准备EJS模板环境: () => useHost().ejs.prepareContext(),
    求值EJS: (text, env) => useHost().ejs.evaluate(text, env),
    EJS语法错误: text => useHost().ejs.syntaxError(text),
    展开酒馆宏: text => useHost().macros.expand(text),
    取助手变量: option => useHost().vars.get(option),
    空表头也算命中: true,
  };
}

export interface WorldbookReadOptions {
  excludeNames?: string[];
  includeGlobal?: boolean;
  signal?: AbortSignal;
  模板重试等待毫秒?: readonly number[];
}

export async function getActiveWorldbookText(scanText: string, options: WorldbookReadOptions = {}): Promise<string> {
  const 环境 = 导演求值环境();
  const excludes = (options.excludeNames ?? []).map(s => String(s).trim()).filter(Boolean);
  const isExcluded = (entry: any) => Boolean(entry && (是别的插件条目(entry, '剧情导演') || 是某家的条目(entry, '剧情导演') || 命中排除(entry, excludes)));
  const 排除挡掉: string[] = [];
  let 跳过ACU纪要数 = 0;

  const names = 候选世界书(useHost(), Boolean(options.includeGlobal));
  if (names.length === 0) return '';

  const 等待序列 = options.模板重试等待毫秒 ?? 默认模板重试等待毫秒;
  let env: any = null;
  for (let attempt = 0; attempt <= 等待序列.length; attempt++) {
    if (options.signal?.aborted) throw 取消错误();
    env = await 取EJS模板环境(attempt === 0 ? 环境 : { ...环境, 禁用缓存: true });
    if (env && typeof env.getWorldInfoActivatedData === 'function') {
      if (attempt > 0) console.info(`[剧情导演] 模板环境在第 ${attempt} 次重试后就绪`);
      break;
    }
    if (attempt < 等待序列.length) await 等或取消(等待序列[attempt], options.signal);
  }

  const 主AI可用 = Boolean(env && typeof env.getWorldInfoActivatedData === 'function');
  const 激活环境 = 主AI可用 ? env : null;
  if (!主AI可用) {
    console.warn('[剧情导演] 模板环境不可用，跳过世界书读取（主 AI 激活），已改用内置激活兜底（蓝灯常驻 + 绿灯关键词）');
  }

  const activatedAll: any[] = [];
  for (const name of names) {
    if (options.signal?.aborted) throw 取消错误();
    let activated: any[];
    try {
      activated = 主AI可用 ? ((await env.getWorldInfoActivatedData(name, scanText)) || []) : await 内置激活(name, scanText);
    } catch (error) {
      if (主AI可用) console.warn(`[剧情导演] 主 AI 激活世界书「${name}」失败，已回退内置激活:`, error);
      activated = await 内置激活(name, scanText);
    }
    for (const entry of activated) {
      if (!entry || entry.disable || entry.enabled === false || !entry.content) continue;
      if (是ACU纪要相关(entry)) {
        跳过ACU纪要数 += 1;
        continue;
      }
      if (isExcluded(entry)) {
        排除挡掉.push(条目标签(entry));
        continue;
      }
      activatedAll.push(entry);
    }
  }

  if (跳过ACU纪要数 > 0) {
    console.info(`[剧情导演] 世界书激活层已跳过 ${跳过ACU纪要数} 条 ACU 纪要/索引条目（改由两级记忆通道读取，避免双重注入）`);
  }
  if (排除挡掉.length > 0) console.info(`[剧情导演] ${排除说明(排除挡掉)}`);

  const ctx = await 组装求值上下文(scanText, 收集表格名(activatedAll.map(entry => entry.content)), 环境);
  const loggedMissingTables = new Set<string>();
  const lines: string[] = [];
  for (const entry of activatedAll) {
    if (options.signal?.aborted) throw 取消错误();
    const label = 条目标签(entry);
    for (const table of 收集表格名([entry.content])) {
      if (!ctx.sheets.some(sheet => sheet.name === table) && !loggedMissingTables.has(table)) {
        loggedMissingTables.add(table);
        console.warn(`[剧情导演] 世界书条目「${label}」引用了不存在的表: ${table}, 请在世界书里改成正确的表名`);
      }
    }
    const text = await 求值条目文本(entry.content, ctx, entry.content.includes('<%') ? 激活环境 : null, label);
    if (text.trim()) lines.push(text);
  }
  return lines.join('\n\n');
}
