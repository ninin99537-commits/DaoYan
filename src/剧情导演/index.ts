import { setActivePinia } from 'pinia';
import { pinia } from './pinia';
import { getSettings, 旧版残留键, 清掉旧版残留键, 迁移故事类型名 } from './settings';
import { 清空导演条目 } from './世界书落点';
import { captureConsole, useDeathStore, useDebugStore, useStateStore, 读离线状态 } from './state';
import { 熔断可放行, 熔断冷却毫秒, 裁剪聊天内置记忆, 读玩家纸条 } from './运行状态';
import { updateDirector, 中止导演推进 } from './update';
import { 中止内置记忆压缩, 重置记忆失败状态, 裁剪待合并内置记忆 } from './导演记忆';
import { 重置向量失败状态 } from './记忆向量';
import { remove本幕指令, renew本幕指令, sync编剧备忘, sync本幕指令, 应注入的指令文本 } from './注入';
import { 执行事前校准, 中止事前校准 } from './事前校准';
import { 导演正在酒馆转发 } from './api';
import { toastInfo, toastWarning, 设提示档位 } from './toast';
/** 2026-11-13 A 案: "疑似旧条目"只提示一次 —— 每次启动都弹等于噪音 */
let 已提示过疑似旧条目 = false;
import { useHost } from './host';
import { createTextFilter } from '../共用/楼层标签过滤';
import './悬浮球界面';

/**
 * 构建标记(每次改完构建换一次)。
 *
 * 为什么要有: "发一条消息被调用多次"这类问题, 第一件事是确认**酒馆里跑的是哪一版**。
 * 控制台第一行的 `载入构建 xxx` 就是答案; 如果它和 dist 目录里的不一样, 说明导入的是旧文件。
 */
export const 构建标记 = 'daoyan-2026-12-04-7019faf8-图纸·石墨重构(面板图签格+次要块收成折叠项+扩音器球标+修订标记提示条+引出标注气泡+细节打磨)';

setActivePinia(pinia);
captureConsole();
// 可观测性: 读到设置的那一刻就把提示条档位钉上(面板没打开也要管住"开始推进"这类事件);
// 此刻酒馆 API 可能还没就绪 → 读不到就保持默认档「完成与异常」, 推进流程里还会再同步一次。
try {
  设提示档位(getSettings().导演.提示条);
} catch {
  // 忽略
}

/** 群聊提示只弹一次, 避免每条消息刷屏 */
let 已提示群聊 = false;
/** 熔断提示也只在"刚进入暂停"时弹一次(每轮弹会训练人忽略提示条); 页面刷新后允许再弹一次 */
let 已提示熔断 = false;

/** 将内存里的死亡待决态与当前账本对齐，避免切聊天/删楼回退后沿用旧聊天的锁定态 */
function 同步死亡待决(): void {
  if (useStateStore().data?.待决死亡) useDeathStore().markPending();
  else useDeathStore().settle();
}

/** 暂停注入: 群聊(首版不支持) 或 死亡抉择待定 */
function 暂停注入(): boolean {
  try {
    return useHost().chat.isGroupChat() || useDeathStore().pending;
  } catch {
    return false;
  }
}

/** 楼层发生过删除/切换且尚未完成重载时置脏，供生成前按需 reload（常规发送复用内存状态，省去无谓重读与克隆） */
let 楼层待重载 = false;
/** 上一次 depth 0 注入是否携带了【本轮即时校准】，供后续 quiet 生成剥离残留校准文本 */
let 上次含临时校准 = false;

function handleChatChanged() {
  楼层待重载 = false;
  上次含临时校准 = false;
  useStateStore().reload();
  同步死亡待决();
  useDebugStore().clear();
  const settings = getSettings();
  if (settings.启用导演) {
    sync编剧备忘(useStateStore().data, settings.导演.注入世界书条目, settings).catch(error => {
      console.error('[剧情导演] 切聊天同步编剧备忘失败:', error);
    });
    renew本幕指令(useStateStore().data, settings, 暂停注入());
  }
}

async function handleMessageReceived(message_id: number) {
  const settings = getSettings();
  if (!settings.启用导演) return; // 总开关
  if (!settings.导演.自动接管) return;
  // 楼层 #0 是角色卡开场白：进入新聊天或切换/重滑开场白时酒馆也会触发 MESSAGE_RECEIVED(0)，不自动推进
  if (!Number.isFinite(message_id) || message_id <= 0) {
    console.info('[剧情导演] 跳过开场白楼层(#0)的自动推进（如需从开场白初始化，可手动点击推进）');
    return;
  }
  // F 剧终停引擎: 剧终后自动路径整体跳过(不调引擎、不注入)
  if (useStateStore().data.已剧终) {
    console.info('[剧情导演] 已剧终, 自动路径整体跳过');
    return;
  }
  // I 熔断: 连败达阈值后暂停自动推进(不是改你的「自动接管」开关 —— 那一直是 true, 这里只是多一道闸)。
  // 2026-11-08 三条修正:
  //   ① 冷却已过就放行**一次**试探(否则"不跑→不成功→不复位"死锁, 只能靠用户找到面板按钮);
  //   ② 首次暂停弹一次提示条(以前只 console.warn, 用户除了翻控制台根本不知道);
  //   ③ 熔断期间注入也撤(见 注入.ts), 别让正文继续拿一道越来越过期的指令演。
  const 离线 = 读离线状态();
  // 恢复(或本来就没停)时把提示标记清掉 —— 否则"修好之后又坏一次"不会再弹, 用户永久失明
  if (!离线.自动暂停) 已提示熔断 = false;
  if (!熔断可放行(离线)) {
    if (!已提示熔断) {
      已提示熔断 = true;
      toastWarning(
        `剧情导演: 引擎连败 ${离线.连败次数} 次，已暂停自动推进（原因：${离线.最后失败原因 || '未知'}）。` +
          `面板「本幕」页可点「恢复自动接管」；${Math.round(熔断冷却毫秒 / 60000)} 分钟后也会自动再试一次。`,
        '剧情导演',
      );
    }
    console.warn('[剧情导演] 引擎已暂停（熔断），自动路径跳过');
    return;
  }
  if (离线.自动暂停) console.info('[剧情导演] 熔断冷却已过，放行一次试探（成功即恢复）');
  if (useHost().chat.isGroupChat()) {
    console.warn('[剧情导演] 群聊首版不支持, 已暂停推进');
    if (!已提示群聊) {
      已提示群聊 = true;
      toastWarning('剧情导演: 首版不支持群聊, 已暂停(请在单聊中使用)', '剧情导演');
    }
    return;
  }
  let latest;
  try {
    const messages = useHost().chat.messages(message_id);
    latest = messages[messages.length - 1];
  } catch {
    return;
  }
  if (!latest || latest.message_id <= 0 || latest.role !== 'assistant' || latest.is_hidden) {
    // 诊断(2026-10-29): 这条日志专门用来抓"玩家一发消息就被推进"。
    // 正常情况下看到的应该是 role=user → 跳过; 若看到 role=assistant 而楼层是玩家楼, 才是真 bug。
    console.info(
      `[剧情导演] 消息事件 #${message_id} role=${String(latest?.role ?? '未知')} hidden=${latest?.is_hidden ? '是' : '否'} → 跳过(不是AI正文)`,
    );
    return;
  }
  // 正文过短(疑似被截断/内容太少、没有足够剧情)时跳过自动推进, 避免白烧一次引擎请求。
  // **与彼方/烟火同口径**: 用标签过滤**之后**的文本判断 —— 思维链占比高的回复用原文判断
  // 会误以为很长, 过滤后才是真正的剧情正文; 只剔换行/制表, 保留普通空格(英文文本不被低估)。
  const replyText = createTextFilter(settings.标签)(String(latest.message ?? '')).replace(/[\r\n\t]+/g, '').trim();
  if (replyText.length < 500) {
    console.warn(`[剧情导演] 最新正文回复过短(过滤后 ${replyText.length}字), 疑似被截断, 已跳过本次自动推进`);
    return;
  }
  const frequency = Math.max(1, settings.导演.更新频率);
  if (frequency > 1) {
    const 账本 = useStateStore().data;
    const lastId = useHost().chat.lastMessageId();
    const from = Math.max(0, (账本.处理到楼层 ?? 0) + 1);
    if (lastId >= from) {
      const fresh = useHost().chat.messages(`${from}-${lastId}`, { role: 'assistant' }).filter(message => !message.is_hidden);
      if (fresh.length % frequency !== 0) return;
    }
  }
  await updateDirector(false, `消息事件 #${message_id}`);
}

function refreshAfterFloorChange() {
  楼层待重载 = false;
  上次含临时校准 = false;
  useStateStore().reload();
  同步死亡待决();
  const settings = getSettings();
  if (!settings.启用导演) return;
  sync编剧备忘(useStateStore().data, settings.导演.注入世界书条目, settings).catch(() => {
    // 忽略
  });
  renew本幕指令(useStateStore().data, settings, 暂停注入());
}

$(() => {
  // 推进防抖: 流式收尾/重roll 短时间连发 MESSAGE_RECEIVED 时只推进最后一条
  let tickTimer: ReturnType<typeof setTimeout> | null = null;
  function clearPendingTick() {
    if (tickTimer) {
      clearTimeout(tickTimer);
      tickTimer = null;
    }
  }
  let deleteRefreshTimer: ReturnType<typeof setTimeout> | null = null;
  function clearPendingDeleteRefresh() {
    if (deleteRefreshTimer) {
      clearTimeout(deleteRefreshTimer);
      deleteRefreshTimer = null;
    }
  }
  useHost().events.onMessageReceived((message_id: number) => {
    clearPendingTick();
    // 错峰防抖(2600ms，与彼方 1000ms / 烟火 1800ms 错开)，避免三家同时扫世界书造成主线程卡顿
    tickTimer = setTimeout(() => {
      tickTimer = null;
      handleMessageReceived(message_id).catch(error => console.error('[剧情导演] 消息处理失败:', error));
    }, 2600);
  });
  useHost().events.onMessageDeleted(() => {
    clearPendingTick();
    clearPendingDeleteRefresh();
    楼层待重载 = true;
    中止内置记忆压缩('楼层已删除');
    try {
      const 末层 = useHost().chat.lastMessageId();
      if (末层 >= 0) {
        裁剪聊天内置记忆(末层);
        const 当前聊ID = String(useHost().chat.currentChatId() ?? '').trim();
        if (当前聊ID) 裁剪待合并内置记忆(当前聊ID, 末层);
      }
    } catch {
      // 忽略
    }
    deleteRefreshTimer = setTimeout(() => {
      deleteRefreshTimer = null;
      refreshAfterFloorChange();
    }, 2000);
  });
  useHost().events.onMessageSwiped((messageId?: number) => {
    clearPendingTick();
    clearPendingDeleteRefresh();
    中止内置记忆压缩('楼层已切换滑动版本');
    // P8r 边界补强：若用户删回更早楼层后对该楼原位重 roll(Swipe)，清掉覆盖该楼及之后的旧 DM，
    // 等新版本出窗后重新压缩（正常重 roll 最新楼时该楼尚未进 DM，裁剪内部检测到无变化会直接零写盘跳过）
    try {
      const 标 = typeof messageId === 'number' && Number.isFinite(messageId) ? messageId : useHost().chat.lastMessageId();
      if (标 > 0) {
        裁剪聊天内置记忆(标 - 1);
        const 当前聊ID = String(useHost().chat.currentChatId() ?? '').trim();
        if (当前聊ID) 裁剪待合并内置记忆(当前聊ID, 标 - 1);
      }
    } catch {
      // 忽略
    }
    refreshAfterFloorChange();
  });
  let lastChatId: string | null = null;
  try {
    lastChatId = useHost().chat.currentChatId();
  } catch {
    // 读取失败则首次 CHAT_CHANGED 直接刷新
  }
  useHost().events.onChatChanged((new_chat_id: string) => {
    if (lastChatId !== new_chat_id) {
      lastChatId = new_chat_id;
      clearPendingTick();
      clearPendingDeleteRefresh();
      中止事前校准('已切换聊天');
      中止导演推进('已切换聊天');
      中止内置记忆压缩('已切换聊天');
      重置记忆失败状态();
      重置向量失败状态();
      handleChatChanged();
    }
  });
  // -------------------------------------------------------------------------
  // 生成前: 默认只做同步幂等重注；仅当用户显式开启「事前校准」时才在 ACU 之后跑 1.5k token 极轻量微调。
  // 等待期间点酒馆红停止键可通过中止闸直接取消本次发送，不发给主 AI、不留任何副作用。
  // -------------------------------------------------------------------------
  const disposeAbortGate = useHost().preSend?.installAbortGate?.() ?? (() => {});
  $(window).on('pagehide', () => {
    disposeAbortGate();
  });
  /** 防重入锁：事前校准进行中或导演自身正在走 generateRaw 转发时，绝不再二次进入生成前处理 */
  let 事前校准进行中 = false;
  const 生成前处理 = async (type?: unknown, options?: any, dryRun?: unknown) => {
    try {
      // 跳过 dryRun / quiet 后台生成，以及任何重入事件（防止后台 generateRaw 把自己再次拖进事前校准死循环）
      if (事前校准进行中 || 导演正在酒馆转发()) return;
      const t = String(type ?? '').trim().toLowerCase();
      if (dryRun) return;
      if (t === 'quiet' || options?.quiet_prompt) {
        if (上次含临时校准) {
          const 当前设置 = getSettings();
          if (!当前设置.启用导演) remove本幕指令();
          else sync本幕指令(useStateStore().data, 当前设置, 暂停注入());
          上次含临时校准 = false;
        }
        return;
      }
      const settings = getSettings();
      if (!settings.启用导演) {
        remove本幕指令();
        上次含临时校准 = false;
        // 总开关 OFF = 零影响：世界书常驻条目也一并撤掉（否则主 AI 照样看得见账本事实）
        sync编剧备忘(useStateStore().data, false, settings).catch(error =>
          console.warn('[剧情导演] 停用时清理编剧备忘失败:', error),
        );
        return;
      }
      // 生成前仅在删楼/切分支待重载、楼层回退到锚点之前、或尚未加载出有效账本时才 reload；
      // 常规连续发送直接复用内存里已同步的账本，避免每次点发送都重读变量 + 深拷贝整份账本。
      const store = useStateStore();
      let 需重载 = 楼层待重载 || (Number(store.data?.锚点楼层 ?? -1) < 0);
      if (!需重载) {
        try {
          const 末层 = useHost().chat.lastMessageId();
          if (末层 >= 0 && 末层 < Number(store.data?.锚点楼层 ?? -1)) 需重载 = true;
        } catch {
          // 忽略
        }
      }
      if (需重载) {
        楼层待重载 = false;
        store.reload();
        同步死亡待决();
      }
      const 暂停 = 暂停注入();
      sync本幕指令(store.data, settings, 暂停);
      上次含临时校准 = false;

      if (settings.导演.事前校准) {
        let 发起聊天: string | null = null;
        try {
          发起聊天 = useHost().chat.currentChatId();
        } catch {
          发起聊天 = null;
        }
        const 有效平静 = !!settings.导演.平静模式 || 读玩家纸条().暂缓轮数 > 0;
        const 基础指令 = 应注入的指令文本(store.data, settings, 暂停);
        事前校准进行中 = true;
        let 校准: Awaited<ReturnType<typeof 执行事前校准>>;
        try {
          校准 = await 执行事前校准({
            账本: store.data,
            settings,
            基础指令,
            有效平静,
            暂停注入: 暂停,
            type,
            options,
            dryRun,
            preSend: useHost().preSend,
          });
        } finally {
          事前校准进行中 = false;
        }
        let 当前聊天: string | null = null;
        try {
          当前聊天 = useHost().chat.currentChatId();
        } catch {
          当前聊天 = null;
        }
        if (发起聊天 && 当前聊天 && 当前聊天 !== 发起聊天) {
          console.warn('[剧情导演] 事前校准期间切换了聊天，丢弃过期校准结果');
          return;
        }
        const 此刻设置 = getSettings();
        if (!此刻设置.启用导演) {
          remove本幕指令();
          上次含临时校准 = false;
          return;
        }
        if (校准.状态 === '用户中止') {
          toastInfo('已中止本次发送（事前校准已取消）', '剧情导演');
          return;
        }
        if (校准.状态 === '已校准' && 校准.校准文本 && 此刻设置.导演.事前校准) {
          sync本幕指令(store.data, 此刻设置, 暂停注入(), 校准.校准文本);
          上次含临时校准 = true;
        }
      }
    } catch (error) {
      // 这里是宿主 await 的回调: 抛出去会变成 "Error in event listener"(被吞), 但生成会继续。
      // 仍然兜住, 保证"绝不因为导演出错而挡住玩家"。
      console.error('[剧情导演] 生成前处理失败(本次生成照常放行):', error);
    }
  };
  const 绑定生成前 = useHost().events.onGenerationAfterCommandsLast ?? useHost().events.onGenerationAfterCommands;
  绑定生成前(生成前处理);
  // 脚本可能在聊天尚未加载完时启动: 延迟补读一次账本
  setTimeout(() => {
    try {
      const store = useStateStore();
      const meta = useHost().vars.get({ type: 'chat' })?.['剧情导演'];
      const hasSnapshots = Array.isArray(meta?.快照楼层) && meta.快照楼层.length > 0;
      if (hasSnapshots && !store.data.章回 && (store.data.伏笔?.length ?? 0) === 0) {
        store.reload();
        同步死亡待决();
        console.info('[剧情导演] 聊天就绪后补读账本快照');
      }
    } catch {
      // 忽略
    }
  }, 3000);
  // 启动自检(2026-10-30): 总开关是关的, 就不该在世界书里留着导演条目(旧版本可能留了一条"暂无特别指令")。
  // 这里补一次清理 —— 用户关掉插件后不该还有条目在影响主 AI。
  setTimeout(() => {
    try {
      if (!getSettings().启用导演) {
        void 清空导演条目()
          .then(({ 删掉, 疑似 }) => {
            if (删掉.length > 0) console.info(`[剧情导演] 总开关关闭中, 已清掉世界书里的导演条目: ${删掉.join('、')}`);
            // 2026-11-13 A 案: 旧版命名的条目**不再自动删**（会误删用户自建条目）→ 只提示一次，
            // 让用户自己去世界书面板清理。静默不管等于"关了插件还有条目在生效"。
            if (疑似.length > 0 && !已提示过疑似旧条目) {
              已提示过疑似旧条目 = true;
              const 前几条 = 疑似.filter((_, i) => i < 3).map(项 => `${项.书}#${项.条目}`);
              console.warn(`[剧情导演] 世界书里还有 ${疑似.length} 条疑似旧版命名的条目: ${前几条.join('、')}`);
              toastWarning(
                `剧情导演: 世界书里有 ${疑似.length} 条疑似旧版命名的条目 —— 插件不再自动删除, 请在酒馆世界书里手动清理`,
                '剧情导演',
              );
            }
          })
          .catch(error => console.warn('[剧情导演] 启动清理世界书条目失败:', error));
      }
    } catch {
      // 忽略
    }
  }, 4000);
  // 载入横幅(2026-10-29): 排查"发一条消息被调用多次"时, 这行是唯一可信的自报家门 ——
  // 它同时告诉我们"酒馆里跑的是哪一版"和"挂了哪些事件"。
  console.info(
    `[剧情导演] 载入构建 ${构建标记} | 事件: MESSAGE_RECEIVED, MESSAGE_DELETED, MESSAGE_SWIPED, CHAT_CHANGED, GENERATION_AFTER_COMMANDS`,
  );
  // 旧版本残留探测(取证用): 只要存储里还有这几把键, 就说明"生成前规划"那一版曾经存过设置。
  // 若脚本也是旧文件, 症状就是**玩家一发消息就立刻发出请求** —— 那正是不该发生的事。
  try {
    // 故事类型改名(2026-11-12): 必须在读设置之前换掉老值, 否则老值会被 schema 静默回落成「不限」
    迁移故事类型名();
    const 原始 = useHost().vars.get({ type: 'global' })?.['剧情导演_settings'] as Record<string, unknown> | undefined;
    const 旧键 = 旧版残留键.filter(
      key => 原始 && Object.prototype.hasOwnProperty.call(原始, key),
    );
    const 已清 = 清掉旧版残留键();
    if (已清.length > 0) {
      console.info(`[剧情导演] 已清理旧版设置残留键: ${已清.join('、')}（不影响运行, 只是消除误导与冗余体积）`);
    }
    // 只有"生成前规划"那几把键才说明可能跑着旧脚本; 真实命运模式只是被并进档位, 不值得报警
    if (旧键.some(key => key !== '真实命运模式')) {
      console.warn(
        `[剧情导演] 检测到旧版本设置残留(${旧键.join(', ')}) —— 说明"生成前规划"那一版曾在这个浏览器里保存过设置;` +
          ` 若脚本仍是旧文件, 玩家一发消息就会立刻发请求。请删掉旧脚本条目后导入最新 dist 并刷新。`,
      );
    }
  } catch {
    // 忽略: 取证失败不影响运行
  }
});
