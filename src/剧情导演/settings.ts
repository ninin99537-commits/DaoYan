import { klona } from 'klona';
import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { useHost } from './host';
import { SettingsSchema, 故事类型旧名, type Settings, type 故事类型 } from './schema';
import { 建写回闸门, type 写回闸门 as 写回闸门类型 } from '../共用/设置写回';

const SETTINGS_KEY = '剧情导演_settings';

let globalReadCache: Settings | null = null;
let globalReadTime = 0;
let 闸门: 写回闸门类型 | null = null;
let 取消待保存定时器: (() => void) | null = null;
let 冲刷待保存: (() => void) | null = null;

function 取闸门(): 写回闸门类型 {
  if (!闸门) {
    闸门 = 建写回闸门(
      {
        读: () => useHost().vars.get({ type: 'global' })?.[SETTINGS_KEY],
        写: 份 => { useHost().vars.update(variables => ((variables[SETTINGS_KEY] = 份), variables), { type: 'global' }); },
      },
      { 收集删除: false },
    );
  }
  return 闸门;
}

const 关闸门 = () => { 闸门 = null; };
const invalidateReadCache = () => { globalReadCache = null; globalReadTime = 0; };
const 是普通对象 = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);

const 取关键开关 = (s: Settings) => [!!s.启用导演, !!s.导演?.平静模式, !!s.导演?.事前校准, !!s.导演?.自动接管, !!s.导演?.注入世界书条目, !!s.决策?.启用];

export function resetSettingsReadCacheForTest() { 取消待保存定时器?.(); 冲刷待保存 = null; invalidateReadCache(); 关闸门(); }
export function flushSettings(): void { 冲刷待保存?.(); }

function 读全局设置(): { 设置: Settings; 成功: boolean } {
  const 失败 = (msg: string, detail?: unknown) => {
    console.warn(msg, detail);
    关闸门();
    return { 设置: SettingsSchema.parse({}), 成功: false };
  };
  let 原始: any;
  try {
    原始 = useHost().vars.get({ type: 'global' })?.[SETTINGS_KEY];
  } catch (error) {
    return 失败('[剧情导演] 读取全局设置失败, 已暂停写回(绝不用默认值覆盖真数据):', error);
  }
  if (原始 === undefined || 原始 === null) {
    const 默认 = SettingsSchema.parse({});
    取闸门().记录基线(默认);
    return { 设置: 默认, 成功: true };
  }
  if (!是普通对象(原始)) return 失败('[剧情导演] 全局设置格式异常(不是对象), 已暂停写回:', 原始);
  const 解析 = SettingsSchema.safeParse(原始);
  if (!解析.success) {
    return 失败('[剧情导演] 全局设置解析失败, 已暂停写回(请检查/清理全局变量 剧情导演_settings):', 解析.error?.message);
  }
  取闸门().记录基线(解析.data);
  return { 设置: 解析.data, 成功: true };
}

function saveToGlobalMerged(settings: Settings) {
  const 当前闸门 = 取闸门();
  if (!当前闸门.可写回()) {
    console.warn('[剧情导演] 尚未成功读到全局设置, 本次改动不落盘(防止用默认值覆盖已配置的接口密钥等)');
    return;
  }
  try {
    if (当前闸门.立即写(settings)) invalidateReadCache();
  } catch (error) {
    console.warn('[剧情导演] 保存全局设置失败:', error);
  }
}

export const useSettingsStore = defineStore('daoyan-settings', () => {
  const settings = ref<Settings>(读全局设置().设置);
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const 清待保存 = () => { if (saveTimer !== null) { clearTimeout(saveTimer); saveTimer = null; } };
  取消待保存定时器 = 清待保存;
  冲刷待保存 = () => { if (saveTimer === null) return; 清待保存(); saveToGlobalMerged(klona(settings.value)); };
  let 上次开关 = 取关键开关(settings.value);
  watch(
    settings,
    value => {
      const 当前开关 = 取关键开关(value);
      const 关键开关变了 = 当前开关.some((v, i) => v !== 上次开关[i]);
      上次开关 = 当前开关;
      if (关键开关变了) {
        清待保存();
        saveToGlobalMerged(klona(value));
        invalidateReadCache();
        return;
      }
      globalReadCache = klona(value);
      globalReadTime = Date.now();
      清待保存();
      saveTimer = setTimeout(() => {
        saveTimer = null;
        saveToGlobalMerged(klona(value));
      }, 300);
    },
    { deep: true, flush: 'sync' },
  );
  return { settings };
});

export function 删除全局接口预设(预设名: string): boolean {
  const 名 = String(预设名 ?? '').trim();
  if (!名) return false;
  取消待保存定时器?.();
  if (!取闸门().可写回()) return false;
  try {
    useHost().vars.update(variables => {
      const 份 = variables[SETTINGS_KEY];
      if (是普通对象(份) && 是普通对象(份.接口预设) && 名 in 份.接口预设) delete 份.接口预设[名];
      return variables;
    }, { type: 'global' });
    invalidateReadCache();
    读全局设置();
    return true;
  } catch (error) {
    console.warn('[剧情导演] 删除接口预设失败:', error);
    return false;
  }
}

export function 立即保存设置(settings: Settings) {
  取消待保存定时器?.();
  saveToGlobalMerged(klona(settings));
  invalidateReadCache();
}

export const 旧版残留键 = ['生成前规划', '生成前规划超时秒', '记忆未就绪策略', '提前启动规划', '真实命运模式'] as const;
export const 旧版导演残留键 = ['破限', '头部填充', '头部填充文本', '防截断'] as const;

export function 迁移真实命运(原始: any): number | null {
  if (!是普通对象(原始) || 原始.真实命运模式 !== true) return null;
  const 档 = Number(原始?.导演?.强度档位);
  return Number.isFinite(档) && 档 < 3 ? 3 : null;
}

export function 迁移故事类型(原始: any): 故事类型 | null {
  const 旧值 = 是普通对象(原始) && 是普通对象(原始.导演) ? 原始.导演.类型 : undefined;
  return typeof 旧值 === 'string' ? (故事类型旧名[旧值] ?? null) : null;
}

export function 迁移故事类型名(): { 从: string; 到: 故事类型 } | null {
  try {
    const 原始 = useHost().vars.get({ type: 'global' })?.[SETTINGS_KEY];
    const 新值 = 迁移故事类型(原始);
    if (!新值) return null;
    const 旧值 = (原始 as any).导演.类型 as string;
    useHost().vars.update(variables => {
      const 份 = variables[SETTINGS_KEY];
      if (是普通对象(份)) 份.导演 = { ...(是普通对象(份.导演) ? 份.导演 : {}), 类型: 新值 };
      return variables;
    }, { type: 'global' });
    invalidateReadCache();
    读全局设置();
    try { const store = useSettingsStore(); if (store.settings.导演.类型 !== 新值) store.settings.导演.类型 = 新值; } catch { /* ignore */ }
    console.info(`[剧情导演] 故事类型已改名: 「${旧值}」→「${新值}」（只是名字改了, 你选的东西没变）`);
    return { 从: 旧值, 到: 新值 };
  } catch {
    return null;
  }
}

export function 清掉旧版残留键(): string[] {
  try {
    const 原始 = useHost().vars.get({ type: 'global' })?.[SETTINGS_KEY];
    if (!是普通对象(原始)) return [];
    const 命中 = 旧版残留键.filter(key => Object.prototype.hasOwnProperty.call(原始, key));
    const 导演子 = 是普通对象(原始.导演) ? 原始.导演 : null;
    const 命中导演 = 导演子 ? 旧版导演残留键.filter(key => Object.prototype.hasOwnProperty.call(导演子, key)) : [];
    if (命中.length === 0 && 命中导演.length === 0) return [];
    const 新档 = 迁移真实命运(原始);
    useHost().vars.update(variables => {
      const 份 = variables[SETTINGS_KEY];
      if (是普通对象(份)) {
        if (新档 !== null) 份.导演 = { ...(是普通对象(份.导演) ? 份.导演 : {}), 强度档位: 新档 };
        for (const key of 命中) delete 份[key];
        if (是普通对象(份.导演)) {
          for (const key of 命中导演) delete 份.导演[key];
        }
      }
      return variables;
    }, { type: 'global' });
    if (新档 !== null) console.info(`[剧情导演] 「真实命运模式」已并进档位: 你之前开着它, 强度档位已提到第 ${新档} 档`);
    invalidateReadCache();
    读全局设置();
    try {
      const store = useSettingsStore();
      if (新档 !== null && store.settings.导演.强度档位 !== 新档) store.settings.导演.强度档位 = 新档;
      if ('真实命运模式' in store.settings) delete store.settings.真实命运模式;
    } catch { /* ignore */ }
    return [...命中, ...命中导演.map(key => `导演.${key}`)];
  } catch {
    return [];
  }
}

export function getSettings(): Settings {
  const now = Date.now();
  if (now - globalReadTime <= 500) return globalReadCache ?? useSettingsStore().settings;
  globalReadTime = now;
  const 结果 = 读全局设置();
  globalReadCache = 结果.成功 ? 结果.设置 : null;
  return 结果.成功 ? 结果.设置 : useSettingsStore().settings;
}
