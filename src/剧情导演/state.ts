import { defineStore } from 'pinia';
import { ref } from 'vue';
import { clearAllData, discardSnapshotAt, emptyData, loadData, saveData, SNAPSHOT_LIMIT, STORAGE_KEY, writeStateSnapshot, 保存推进结果, 读离线状态, 读已剧终, 写已剧终, 清推进失败, 设自动暂停, 记推进失败, 熔断阈值, empty离线, type 存档结果, type 离线状态 } from './快照';
import type { 导演账本 } from './schema';
import type { 往返尝试 } from '../共用/模型往返';

export { clearAllData, discardSnapshotAt, emptyData, loadData, SNAPSHOT_LIMIT, STORAGE_KEY, saveData, writeStateSnapshot, 保存推进结果, 读离线状态, 读已剧终, 写已剧终, 清推进失败, 设自动暂停, 记推进失败, 熔断阈值, empty离线 };
export type { 存档结果, 离线状态 };

export const WORLDBOOK_ENTRY_NAME = '【剧情导演】编剧备忘';
export const UI_KEY = '剧情导演_界面';

export const useStateStore = defineStore('daoyan-state', () => {
  const data = ref<导演账本>(loadData());
  const reload = () => {
    data.value = loadData();
  };
  const save = () => saveData(data.value);
  return { data, reload, save };
});

export interface DebugLog {
  time: number;
  model: string;
  replyIds: number[];
  replyPreview: string;
  request: string;
  response: string;
  error: string;
  备注: string[];
  尝试?: 往返尝试[];
}

const 空调试记录 = (): DebugLog => ({
  time: 0,
  model: '',
  replyIds: [],
  replyPreview: '',
  request: '',
  response: '',
  error: '',
  备注: [],
  尝试: [],
});

export const useDebugStore = defineStore('daoyan-debug', () => {
  const log = ref<DebugLog | null>(null);
  const record = (partial: Partial<DebugLog>) => {
    log.value = { ...空调试记录(), ...(log.value ?? {}), ...partial, time: partial.time ?? Date.now() };
  };
  const 开始新记录 = (partial: Partial<DebugLog>) => {
    log.value = { ...空调试记录(), ...partial, time: partial.time ?? Date.now() };
  };
  const clear = () => {
    log.value = null;
  };
  return { log, record, 开始新记录, clear };
});

export const useConsoleStore = defineStore('daoyan-console', () => {
  const lines = ref<{ time: number; type: string; text: string }[]>([]);
  const record = (type: string, ...args: unknown[]) => {
    const text = args
      .map(a => {
        if (typeof a === 'string') return a;
        if (a instanceof Error) return a.stack || a.message;
        try {
          return JSON.stringify(a);
        } catch {
          return String(a);
        }
      })
      .join(' ');
    lines.value.push({ time: Date.now(), type, text });
    if (lines.value.length > 300) lines.value = lines.value.slice(-300);
  };
  const clear = () => {
    lines.value = [];
  };
  return { lines, record, clear };
});

let 已接管控制台: Array<{ type: 'log' | 'warn' | 'error' | 'info'; original: (...args: unknown[]) => void; wrapper: (...args: unknown[]) => void }> = [];

export function captureConsole() {
  if (已接管控制台.length > 0) return;
  try {
    const store = useConsoleStore();
    for (const type of ['log', 'warn', 'error', 'info'] as const) {
      const original = console[type];
      const wrapper = (...args: unknown[]) => {
        try {
          store.record(type, ...args);
        } catch {}
        return original.apply(console, args);
      };
      console[type] = wrapper;
      已接管控制台.push({ type, original, wrapper });
    }
  } catch {}
}

export function restoreConsole() {
  for (const { type, original, wrapper } of 已接管控制台) {
    try {
      if (console[type] === wrapper) console[type] = original;
    } catch {}
  }
  已接管控制台 = [];
}

export const useUpdatingStore = defineStore('daoyan-updating', () => {
  const active = ref(false);
  const message = ref('');
  const controller = ref<AbortController | null>(null);
  const start = (text: string): AbortSignal => {
    const abort = new AbortController();
    controller.value?.abort();
    controller.value = abort;
    active.value = true;
    message.value = text;
    return abort.signal;
  };
  const cancel = () => {
    controller.value?.abort();
  };
  const stop = () => {
    controller.value = null;
    active.value = false;
    message.value = '';
  };
  return { active, message, start, cancel, stop };
});

export const useDeathStore = defineStore('daoyan-death', () => {
  const pending = ref(false);
  const markPending = () => {
    pending.value = true;
  };
  const settle = () => {
    pending.value = false;
  };
  return { pending, markPending, settle };
});
