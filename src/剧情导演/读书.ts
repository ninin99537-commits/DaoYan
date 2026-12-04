/**
 * 收集当前聊天激活的世界书条目内容, **直接使用酒馆主 AI 的激活机制**(EjsTemplate 环境里的
 * getWorldInfoActivatedData, 与主 AI 完全一致: 蓝灯常驻、绿灯关键词匹配、概率等)。
 * 默认只读角色卡绑定世界书(主 + 附加)与聊天世界书; 全局世界书由设置开关控制(默认关)。
 * 导演自己写入的条目自动排除; 彼方/烟火等条目照常读取(它们是世界的一部分)。
 * 条目求值(ACU <if>、EJS、宏)复用 共用/条目求值.ts。
 */
import { useHost } from './host';
import { 取EJS模板环境, 组装求值上下文, 收集表格名, 求值条目文本, type 求值环境 } from '../共用/条目求值';
// 排除名单的判定与日志措辞: 与彼方/烟火同一份(共用/世界书排除.ts)
import { 命中排除, 条目标签, 排除说明 } from '../共用/世界书排除';
import { 是索引条目, 是纪要条目, 是包裹条目, 纪要标题前缀 } from './记忆检索';

const SELF_EXCLUDE_MARKS = ['【剧情导演】编剧备忘', '[剧情导演 · 编剧备忘]'];

/** 模板环境初始化瞬态失败时的默认退避等待序列（毫秒）：首次 + 3 次重试，共 4 次尝试 */
const 默认模板重试等待毫秒 = [500, 1000, 1500] as const;

function 抛出取消错误(): never {
  const error = Error('本轮已取消，中止世界书读取');
  error.name = 'AbortError';
  throw error;
}

async function 等或取消(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) 抛出取消错误();
  if (!(ms > 0)) return;
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      const error = Error('本轮已取消，中止世界书读取');
      error.name = 'AbortError';
      reject(error);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
  if (signal?.aborted) 抛出取消错误();
}

/** 关键词命中（内置激活兜底用）：正则 key 直接 test；字符串 key 按大小写不敏感包含匹配 */
function 关键词命中(text: string, key: unknown): boolean {
  if (key instanceof RegExp) {
    try {
      return key.test(text);
    } catch {
      return false;
    }
  }
  const 词 = String(key ?? '').trim();
  if (!词) return false;
  return text.toLowerCase().includes(词.toLowerCase());
}

/** 提取条目的全部绿灯关键词（兼容 getWorldbook 的 strategy.keys 与激活数据的 key） */
function 提取关键词列表(entry: any): unknown[] {
  const out: unknown[] = [];
  const 追加 = (value: unknown) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      for (const item of value) 追加(item);
    } else {
      out.push(value);
    }
  };
  追加(entry?.strategy?.keys);
  追加(entry?.key);
  return out;
}

/**
 * 内置激活（兜底）：EjsTemplate 未就绪或缺少 getWorldInfoActivatedData 时使用。
 * 收录蓝灯常驻 + 绿灯关键词命中条目，跳过禁用/空内容/向量化条目。
 */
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
    if (类型 === 'constant' || entry.constant === true) return true;
    return 提取关键词列表(entry).some(key => 关键词命中(scanText, key));
  });
}

/**
 * 2026-11-30 消除 ACU 记忆双重注入：
 * 导演已通过 `记忆读取.ts` 的两级通道（蓝灯索引 + 按 AM 直读绿灯纪要）把记忆放进【记忆证据】。
 * 若世界书激活层不再挡住这三类 ACU 纪要条目（索引 / 纪要-N / 纪要-包裹-上下），
 * 它们会在【世界书/设定】里整套再灌一遍（真机单轮多出 ~9k 字，AM0001 重复 15 次）。
 * 注意：只挡纪要系列，不挡 ReadableDataTable / 重要物品表 / 地点表等其他 ACU 设定表。
 */
function 是ACU纪要相关(entry: any): boolean {
  if (是索引条目(entry) || 是纪要条目(entry)) return true;
  if (是包裹条目(entry)) {
    const names = [entry?.name, entry?.comment].map(x => String(x ?? '').trim()).filter(Boolean);
    return names.some(name => name.startsWith(纪要标题前缀));
  }
  return false;
}

function 导演求值环境(): 求值环境 {
  return {
    文案: {
      名字: '剧情导演',
      缺表: (缺失, 可用) => `[剧情导演] 世界书 <if cell:> 引用的表未找到: ${缺失}(可用表: ${可用 || '(无)'})`,
      查值失败: (原因, 表名, 行名, 列名, 表头) => `[剧情导演] <if cell:> 查值失败(${原因}): ${表名}/${行名}/${列名}\n  该表实际表头: ${表头}`,
      // 2026-11-11: 以前这里返回 null = "不说"。但 EJS 环境就是**世界书条目激活**的入口
      // (下面的 getWorldInfoActivatedData 也挂在它身上): 它一挂, 这一轮世界书整个读不到
      // (见下面 `if (!env ...) return ''`), 导演只剩账本和最近正文 —— 用户只看到"导演变笨了",
      // 日志里却一个字都没有。静默失败是这个项目最贵的一类 bug, 所以把原因明说出来(措辞跟彼方一致)。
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
  /** 取消信号：用户中断推进时立刻打断模板环境重试等待 */
  signal?: AbortSignal;
  /** 模板环境瞬态不可用时的重试退避等待序列（毫秒）；默认 `[500, 1000, 1500]` */
  模板重试等待毫秒?: readonly number[];
}

export async function getActiveWorldbookText(scanText: string, options: WorldbookReadOptions = {}): Promise<string> {
  const 环境 = 导演求值环境();
  const excludes = [...(options.excludeNames ?? []), ...SELF_EXCLUDE_MARKS].map(s => String(s).trim()).filter(Boolean);
  const isExcluded = (entry: any) => Boolean(entry && (entry?.extra?.daoyan === true || 命中排除(entry, excludes)));
  /** 被排除名单挡掉的条目(静默排除是排查黑洞: 挡没挡住要能看见) */
  const 排除挡掉: string[] = [];
  /** 被两级记忆通道接管、避免双重注入而跳过的 ACU 纪要/索引条数 */
  let 跳过ACU纪要数 = 0;
  const names: string[] = [];
  try {
    const charWorldbooks = useHost().worldbook.boundNames();
    if (charWorldbooks?.primary) names.push(charWorldbooks.primary);
    (charWorldbooks?.additional ?? []).forEach(name => names.push(name));
  } catch {
    // 未打开角色卡时忽略
  }
  try {
    const chatWorldbook = useHost().worldbook.chatName();
    if (chatWorldbook) names.push(chatWorldbook);
  } catch {
    // 忽略
  }
  if (options.includeGlobal) {
    try {
      useHost().worldbook.globalNames().forEach(name => names.push(name));
    } catch {
      // 忽略
    }
  }
  if (names.length === 0) return '';
  // 首轮自动推进时外部插件可能尚未完成初始化，做短退避重试（可被 signal 立即打断）。
  const 等待序列 = options.模板重试等待毫秒 ?? 默认模板重试等待毫秒;
  let env: any = null;
  for (let attempt = 0; attempt <= 等待序列.length; attempt++) {
    if (options.signal?.aborted) 抛出取消错误();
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
  {
    const seen = new Set<string>();
    for (const name of names) {
      if (seen.has(name)) continue;
      seen.add(name);
      let activated: any[];
      try {
        activated = 主AI可用
          ? ((await env.getWorldInfoActivatedData(name, scanText)) || [])
          : await 内置激活(name, scanText);
      } catch {
        continue;
      }
      for (const entry of activated) {
        if (!entry || entry.disable || entry.enabled === false || !entry.content)
          continue;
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
  }
  if (跳过ACU纪要数 > 0)
    console.info(`[剧情导演] 世界书激活层已跳过 ${跳过ACU纪要数} 条 ACU 纪要/索引条目（改由两级记忆通道读取，避免双重注入）`);
  if (排除挡掉.length > 0)
    console.info(`[剧情导演] ${排除说明(排除挡掉)}`);
  const ctx = await 组装求值上下文(scanText, 收集表格名(activatedAll.map(entry => entry.content)), 环境);
  const loggedMissingTables = new Set<string>();
  const lines: string[] = [];
  for (const entry of activatedAll) {
    const label = 条目标签(entry);
    for (const table of 收集表格名([entry.content])) {
      if (!ctx.sheets.some(s => s.name === table) && !loggedMissingTables.has(table)) {
        loggedMissingTables.add(table);
        console.warn(`[剧情导演] 世界书条目「${label}」引用了不存在的表: ${table}, 请在世界书里改成正确的表名`);
      }
    }
    const needsEjs = entry.content.includes('<%');
    const text = await 求值条目文本(entry.content, ctx, needsEjs ? 激活环境 : null, label);
    if (!text.trim()) continue;
    lines.push(text);
  }
  return lines.join('\n\n');
}
