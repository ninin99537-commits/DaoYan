import { setActivePinia } from 'pinia';
import { pinia } from './pinia';
import { flushSettings, getSettings, 旧版残留键, 清掉旧版残留键, 迁移故事类型名 } from './settings';
import { 清空导演条目 } from './世界书落点';
import { captureConsole, restoreConsole, useDeathStore, useDebugStore, useStateStore, 读离线状态 } from './state';
import { 熔断可放行, 熔断冷却毫秒, 裁剪聊天内置记忆, 读玩家纸条 } from './运行状态';
import { updateDirector, 中止导演推进 } from './update';
import { 中止内置记忆压缩, 重置记忆失败状态, 裁剪待合并内置记忆 } from './导演记忆';
import { 中止向量补算, 重置向量失败状态 } from './记忆向量';
import { remove本幕指令, renew本幕指令, sync编剧备忘, sync本幕指令, 应注入的指令文本 } from './注入';
import { 执行事前校准, 中止事前校准 } from './事前校准';
import { 导演正在酒馆转发 } from './api';
import { toastInfo, toastWarning, 设提示档位, 重置提示条状态 } from './toast';
import { useHost } from './host';
import { createTextFilter } from '../共用/楼层标签过滤';
import { 重置求值缓存 } from '../共用/条目求值';
import './悬浮球界面';

export const 构建标记 = 'daoyan-2026-12-22-a72bde80-同楼层手动重推回读上一楼';

setActivePinia(pinia);
captureConsole();
try { 设提示档位(getSettings().导演.提示条); } catch { /* ignore */ }

let 已提示过疑似旧条目 = false, 已提示群聊 = false, 已提示熔断 = false, 楼层待重载 = false, 上次含临时校准 = false;

const 取当前聊天ID = (): string | null => { try { return useHost().chat.currentChatId(); } catch { return null; } };
const 同步死亡待决 = () => { if (useStateStore().data?.待决死亡) useDeathStore().markPending(); else useDeathStore().settle(); };
const 暂停注入 = (): boolean => { try { return useHost().chat.isGroupChat() || useDeathStore().pending; } catch { return false; } };

function 同步世界书与指令(报错日志?: string): void {
  const settings = getSettings();
  if (!settings.启用导演) return;
  sync编剧备忘(useStateStore().data, settings.导演.注入世界书条目, settings).catch(e => { if (报错日志) console.error(报错日志, e); });
  renew本幕指令(useStateStore().data, settings, 暂停注入());
}

function 裁剪内置记忆至(楼层: number): void {
  if (楼层 < 0) return;
  裁剪聊天内置记忆(楼层);
  const 当前聊ID = String(取当前聊天ID() ?? '').trim();
  if (当前聊ID) 裁剪待合并内置记忆(当前聊ID, 楼层);
}

function 重载账本态(含切聊 = false): void {
  楼层待重载 = false; 上次含临时校准 = false;
  if (含切聊) 重置提示条状态();
  useStateStore().reload();
  同步死亡待决();
  if (含切聊) useDebugStore().clear();
  同步世界书与指令(含切聊 ? '[剧情导演] 切聊天同步编剧备忘失败:' : undefined);
}

async function handleMessageReceived(message_id: number) {
  const settings = getSettings();
  if (!settings.启用导演 || !settings.导演.自动接管) return;
  if (!Number.isFinite(message_id) || message_id <= 0) { console.info('[剧情导演] 跳过开场白楼层(#0)的自动推进（如需从开场白初始化，可手动点击推进）'); return; }
  if (useStateStore().data.已剧终) { console.info('[剧情导演] 已剧终, 自动路径整体跳过'); return; }
  const 离线 = 读离线状态();
  if (!离线.自动暂停) 已提示熔断 = false;
  if (!熔断可放行(离线)) {
    if (!已提示熔断) {
      已提示熔断 = true;
      toastWarning(`剧情导演: 引擎连败 ${离线.连败次数} 次，已暂停自动推进（原因：${离线.最后失败原因 || '未知'}）。面板「本幕」页可点「恢复自动接管」；${Math.round(熔断冷却毫秒 / 60000)} 分钟后也会自动再试一次。`, '剧情导演');
    }
    console.warn('[剧情导演] 引擎已暂停（熔断），自动路径跳过');
    return;
  }
  if (离线.自动暂停) console.info('[剧情导演] 熔断冷却已过，放行一次试探（成功即恢复）');
  if (useHost().chat.isGroupChat()) {
    console.warn('[剧情导演] 群聊首版不支持, 已暂停推进');
    if (!已提示群聊) { 已提示群聊 = true; toastWarning('剧情导演: 首版不支持群聊, 已暂停(请在单聊中使用)', '剧情导演'); }
    return;
  }
  let latest;
  try { const messages = useHost().chat.messages(message_id); latest = messages[messages.length - 1]; } catch { return; }
  if (!latest || latest.message_id <= 0 || latest.role !== 'assistant' || latest.is_hidden) {
    console.info(`[剧情导演] 消息事件 #${message_id} role=${String(latest?.role ?? '未知')} hidden=${latest?.is_hidden ? '是' : '否'} → 跳过(不是AI正文)`);
    return;
  }
  const replyText = createTextFilter(settings.标签)(String(latest.message ?? '')).replace(/[\r\n\t]+/g, '').trim();
  if (replyText.length < 500) { console.warn(`[剧情导演] 最新正文回复过短(过滤后 ${replyText.length}字), 疑似被截断, 已跳过本次自动推进`); return; }
  const frequency = Math.max(1, settings.导演.更新频率);
  if (frequency > 1) {
    const lastId = useHost().chat.lastMessageId(), from = Math.max(0, (useStateStore().data.处理到楼层 ?? 0) + 1);
    if (lastId >= from && useHost().chat.messages(`${from}-${lastId}`, { role: 'assistant' }).filter(m => !m.is_hidden).length % frequency !== 0) return;
  }
  await updateDirector(false, `消息事件 #${message_id}`);
}

$(() => {
  const timers: Record<'tick' | 'del', ReturnType<typeof setTimeout> | null> = { tick: null, del: null };
  let bootReadTimer: ReturnType<typeof setTimeout> | null = null;
  let bootCleanupTimer: ReturnType<typeof setTimeout> | null = null;
  const clearTimer = (...kinds: ('tick' | 'del')[]) => { for (const k of kinds) if (timers[k]) { clearTimeout(timers[k]!); timers[k] = null; } };
  const eventDisposers: Array<() => void> = [];
  const registerDisposer = (handle: unknown) => {
    if (typeof handle === 'function') eventDisposers.push(handle as () => void);
    else if (handle && typeof (handle as { stop?: unknown }).stop === 'function') eventDisposers.push(() => (handle as { stop: () => void }).stop());
  };
  const events = useHost().events;

  registerDisposer(events.onMessageReceived((message_id: number) => {
    clearTimer('tick');
    timers.tick = setTimeout(() => { timers.tick = null; handleMessageReceived(message_id).catch(e => console.error('[剧情导演] 消息处理失败:', e)); }, 2600);
  }));

  registerDisposer(events.onMessageDeleted(() => {
    clearTimer('tick', 'del');
    楼层待重载 = true;
    中止导演推进('楼层已删除'); 中止内置记忆压缩('楼层已删除'); 中止向量补算('楼层已删除');
    try { 裁剪内置记忆至(useHost().chat.lastMessageId()); } catch { /* ignore */ }
    timers.del = setTimeout(() => { timers.del = null; 重载账本态(); }, 2000);
  }));

  registerDisposer(events.onMessageSwiped((messageId?: number) => {
    clearTimer('tick', 'del');
    中止导演推进('楼层已切换滑动版本'); 中止内置记忆压缩('楼层已切换滑动版本'); 中止向量补算('楼层已切换滑动版本');
    try {
      const 标 = typeof messageId === 'number' && Number.isFinite(messageId) ? messageId : useHost().chat.lastMessageId();
      if (标 > 0) 裁剪内置记忆至(标 - 1);
    } catch { /* ignore */ }
    重载账本态();
  }));

  let lastChatId = 取当前聊天ID();
  registerDisposer(events.onChatChanged((new_chat_id: string) => {
    if (lastChatId === new_chat_id) return;
    lastChatId = new_chat_id;
    clearTimer('tick', 'del');
    中止事前校准('已切换聊天'); 中止导演推进('已切换聊天'); 中止内置记忆压缩('已切换聊天');
    重置求值缓存(); 重置记忆失败状态(); 重置向量失败状态();
    重载账本态(true);
  }));

  const disposeAbortGate = useHost().preSend?.installAbortGate?.() ?? (() => {});
  $(window).on('pagehide', () => {
    if (bootReadTimer) { clearTimeout(bootReadTimer); bootReadTimer = null; }
    if (bootCleanupTimer) { clearTimeout(bootCleanupTimer); bootCleanupTimer = null; }
    clearTimer('tick', 'del');
    try { 中止事前校准('页面卸载'); 中止导演推进('页面卸载'); 中止内置记忆压缩('页面卸载'); 中止向量补算('页面卸载'); } catch { /* ignore */ }
    try { remove本幕指令(); flushSettings(); } catch { /* ignore */ }
    try { disposeAbortGate(); } catch { /* ignore */ }
    while (eventDisposers.length > 0) { try { eventDisposers.pop()?.(); } catch { /* ignore */ } }
    restoreConsole();
  });

  let 事前校准进行中 = false;
  const 生成前处理 = async (type?: unknown, options?: any, dryRun?: unknown) => {
    try {
      if (事前校准进行中 || 导演正在酒馆转发()) return;
      if (dryRun) return;
      if (String(type ?? '').trim().toLowerCase() === 'quiet' || options?.quiet_prompt) {
        if (上次含临时校准) {
          const 当前设置 = getSettings();
          if (!当前设置.启用导演) remove本幕指令(); else sync本幕指令(useStateStore().data, 当前设置, 暂停注入());
          上次含临时校准 = false;
        }
        return;
      }
      const settings = getSettings();
      if (!settings.启用导演) {
        remove本幕指令(); 上次含临时校准 = false;
        sync编剧备忘(useStateStore().data, false, settings).catch(e => console.warn('[剧情导演] 停用时清理编剧备忘失败:', e));
        return;
      }
      const store = useStateStore();
      let 需重载 = 楼层待重载 || Number(store.data?.锚点楼层 ?? -1) < 0;
      if (!需重载) try { const 末层 = useHost().chat.lastMessageId(); if (末层 >= 0 && 末层 < Number(store.data?.锚点楼层 ?? -1)) 需重载 = true; } catch { /* ignore */ }
      if (需重载) { 楼层待重载 = false; store.reload(); 同步死亡待决(); }
      const 暂停 = 暂停注入();
      sync本幕指令(store.data, settings, 暂停);
      上次含临时校准 = false;

      if (settings.导演.事前校准) {
        const 发起聊天 = 取当前聊天ID(), 有效平静 = !!settings.导演.平静模式 || 读玩家纸条().暂缓轮数 > 0;
        const 基础指令 = 应注入的指令文本(store.data, settings, 暂停);
        事前校准进行中 = true;
        let 校准: Awaited<ReturnType<typeof 执行事前校准>>;
        try { 校准 = await 执行事前校准({ 账本: store.data, settings, 基础指令, 有效平静, 暂停注入: 暂停, type, options, dryRun, preSend: useHost().preSend }); }
        finally { 事前校准进行中 = false; }
        const 当前聊天 = 取当前聊天ID();
        if (发起聊天 && 当前聊天 && 当前聊天 !== 发起聊天) { console.warn('[剧情导演] 事前校准期间切换了聊天，丢弃过期校准结果'); return; }
        const 此刻设置 = getSettings();
        if (!此刻设置.启用导演) { remove本幕指令(); 上次含临时校准 = false; return; }
        if (校准.状态 === '用户中止') { toastInfo('已中止本次发送（事前校准已取消）', '剧情导演'); return; }
        if (校准.状态 === '已校准' && 校准.校准文本 && 此刻设置.导演.事前校准) { sync本幕指令(store.data, 此刻设置, 暂停注入(), 校准.校准文本); 上次含临时校准 = true; }
      }
    } catch (error) { console.error('[剧情导演] 生成前处理失败(本次生成照常放行):', error); }
  };
  registerDisposer((events.onGenerationAfterCommandsLast ?? events.onGenerationAfterCommands)(生成前处理));

  bootReadTimer = setTimeout(() => {
    bootReadTimer = null;
    try {
      const store = useStateStore(), meta = useHost().vars.get({ type: 'chat' })?.['剧情导演'];
      if (Array.isArray(meta?.快照楼层) && meta.快照楼层.length && Number(store.data.锚点楼层 ?? -1) < 0) {
        store.reload(); 同步死亡待决(); 同步世界书与指令(); console.info('[剧情导演] 聊天就绪后补读账本快照');
      }
    } catch { /* ignore */ }
  }, 3000);

  bootCleanupTimer = setTimeout(() => {
    bootCleanupTimer = null;
    try {
      if (getSettings().启用导演) return;
      void 清空导演条目().then(({ 删掉, 疑似 }) => {
        if (删掉.length) console.info(`[剧情导演] 总开关关闭中, 已清掉世界书里的导演条目: ${删掉.join('、')}`);
        if (疑似.length && !已提示过疑似旧条目) {
          已提示过疑似旧条目 = true;
          console.warn(`[剧情导演] 世界书里还有 ${疑似.length} 条疑似旧版命名的条目: ${疑似.filter((_, i) => i < 3).map(项 => `${项.书}#${项.条目}`).join('、')}`);
          toastWarning(`剧情导演: 世界书里有 ${疑似.length} 条疑似旧版命名的条目 —— 插件不再自动删除, 请在酒馆世界书里手动清理`, '剧情导演');
        }
      }).catch(e => console.warn('[剧情导演] 启动清理世界书条目失败:', e));
    } catch { /* ignore */ }
  }, 4000);

  console.info(`[剧情导演] 载入构建 ${构建标记} | 事件: MESSAGE_RECEIVED, MESSAGE_DELETED, MESSAGE_SWIPED, CHAT_CHANGED, GENERATION_AFTER_COMMANDS`);

  try {
    迁移故事类型名();
    const 原始 = useHost().vars.get({ type: 'global' })?.['剧情导演_settings'] as Record<string, unknown> | undefined;
    const 旧键 = 旧版残留键.filter(key => 原始 && Object.prototype.hasOwnProperty.call(原始, key));
    const 已清 = 清掉旧版残留键();
    if (已清.length) console.info(`[剧情导演] 已清理旧版设置残留键: ${已清.join('、')}（不影响运行, 只是消除误导与冗余体积）`);
    if (旧键.some(key => key !== '真实命运模式')) {
      console.warn(`[剧情导演] 检测到旧版本设置残留(${旧键.join(', ')}) —— 说明"生成前规划"那一版曾在这个浏览器里保存过设置; 若脚本仍是旧文件, 玩家一发消息就会立刻发请求。请删掉旧脚本条目后导入最新 dist 并刷新。`);
    }
  } catch { /* ignore */ }
});
