type GenerationAfterListener = (type: unknown, options: any, dryRun: unknown) => void | Promise<void>;
interface HostVars { get(option: VariableOption): Record<string, any>; update(updater: (vars: Record<string, any>) => Record<string, any>, option: VariableOption): Record<string, any>; del(path: string, option: VariableOption): { variables: Record<string, any>; delete_occurred: boolean }; insertOrAssign(variables: Record<string, any>, option: VariableOption): Record<string, any>; scriptId(): string; }
interface HostChat { messages(range: number | string, options?: Omit<GetChatMessagesOption, 'include_swipes'> & { include_swipes?: false }): ChatMessage[]; lastMessageId(): number; currentChatId(): string | null; isGroupChat(): boolean; recallPlot(messageId: number): string; }
interface HostEvents { onMessageReceived(listener: (messageId: number) => void): EventOnReturn; onMessageDeleted(listener: () => void): EventOnReturn; onMessageSwiped(listener: (messageId?: number) => void): EventOnReturn; onChatChanged(listener: (chatId: string) => void): EventOnReturn; onGenerationAfterCommands(listener: GenerationAfterListener): EventOnReturn; onGenerationAfterCommandsLast?(listener: GenerationAfterListener): EventOnReturn; onGenerationStopped?(listener: () => void): EventOnReturn; }
interface HostPreSend { readPendingUserInput(options?: any): string; installAbortGate(): () => void; markSendAborted(options?: any): void; wasStoppedDuringCurrentSend(): boolean; beginStopButtonUi(onStop: () => void): () => void; proxyChatCompletion?(payload: Record<string, unknown>, signal?: AbortSignal): Promise<Response>; }
interface HostPersona { name(): string | null; description(): string; }
interface HostModel { list(api: { apiurl: string; key?: string }): Promise<string[]>; raw(config: GenerateRawConfig): Promise<string | GenerateDetailedResult>; stop(generationId: string): boolean; }
interface HostMacros { expand(text: string): string; }
interface HostEjs { prepareContext(): Promise<Record<string, any>>; evaluate(text: string, env: Record<string, any>): Promise<string | null>; syntaxError(text: string): Promise<string>; }
interface HostWorldbook { boundNames(): { primary: string | null; additional: string[] }; chatName(): string | null; globalNames(): string[]; entries(name: string): Promise<WorldbookEntry[]>; update(name: string, updater: (entries: WorldbookEntry[]) => TypeFest.PartialDeep<WorldbookEntry>[]): Promise<void>; create(name: string, entries: TypeFest.PartialDeep<WorldbookEntry>[]): Promise<void>; remove(name: string, predicate: (entry: WorldbookEntry) => boolean): Promise<void>; getOrCreateChat(name?: string): Promise<string>; }
interface HostAcu { tables(): any; }
interface HostInject { inject(prompts: InjectionPrompt[]): void; uninject(ids: string[]): void; }
interface Host { vars: HostVars; chat: HostChat; events: HostEvents; worldbook: HostWorldbook; persona: HostPersona; model: HostModel; macros: HostMacros; ejs: HostEjs; acu: HostAcu; inject: HostInject; preSend?: HostPreSend; }

const ABORT_GATE_TAG = Symbol.for('daoyan.preSendAbortGate');
const tryOr = <T>(fn: () => T, fallback: T): T => { try { return fn(); } catch { return fallback; } };
const getHostWindowSafe = (): Window => tryOr(() => (window.parent && window.parent !== window && window.parent.document ? window.parent : window), window);
const getStContext = (): any => tryOr(() => (getHostWindowSafe() as any)?.SillyTavern?.getContext?.() ?? (SillyTavern as any)?.getContext?.() ?? null, null);

function createHostPreSend(): HostPreSend {
  let stoppedDuringCurrentEmit = false, abortCurrentEmitFallback = false;
  let activeStopHandler: (() => void) | null = null;
  const abortedParams = new WeakSet<object>();

  return {
    readPendingUserInput: (options?: any): string => tryOr(() => {
      if (typeof options?.prompt === 'string' && options.prompt.trim()) return options.prompt.trim();
      const ta = getHostWindowSafe().document?.getElementById('send_textarea') as HTMLTextAreaElement | null;
      if (ta && typeof ta.value === 'string' && ta.value.trim()) return ta.value.trim();
      const chat = getStContext()?.chat, last = Array.isArray(chat) ? chat[chat.length - 1] : null;
      return last?.is_user && typeof last.mes === 'string' && last.mes.trim() ? last.mes.trim() : '';
    }, ''),

    installAbortGate(): () => void {
      const doc = getHostWindowSafe().document;
      const triggerStop = (event?: Event) => {
        stoppedDuringCurrentEmit = true;
        if (!activeStopHandler) return;
        if (event) tryOr(() => { event.preventDefault(); event.stopPropagation(); }, undefined);
        const fn = activeStopHandler; activeStopHandler = null; fn();
      };
      const onCaptureClick = (event: Event) => { if ((event.target as Element | null)?.closest?.('#mes_stop')) triggerStop(event); };
      tryOr(() => doc?.addEventListener('click', onCaptureClick, true), undefined);
      const stopEventHandle = tryOr(() => eventOn(tavern_events.GENERATION_STOPPED, () => triggerStop()), null);

      const ctx = getStContext(), source = ctx?.eventSource ?? null, gacType = ctx?.eventTypes?.GENERATION_AFTER_COMMANDS ?? 'GENERATION_AFTER_COMMANDS';
      let unwrapped = false, originalEmit: any = null, wrappedEmit: any = null;
      const isUserForegroundSend = (args: any[]) => {
        const type = String(args[0] ?? '').trim().toLowerCase(), params = args[1];
        return !args[2] && type !== 'quiet' && type !== 'impersonate' && type !== 'continue' && !params?.quiet_prompt && !params?.automatic_trigger;
      };
      const onBeforeEmit = () => { stoppedDuringCurrentEmit = false; abortCurrentEmitFallback = false; };
      const onCheckAbort = (params: any): boolean => {
        const shouldAbort = (params && typeof params === 'object' && abortedParams.has(params)) || abortCurrentEmitFallback;
        if (params && typeof params === 'object') abortedParams.delete(params);
        abortCurrentEmitFallback = false;
        return shouldAbort;
      };
      const 实例标识 = Symbol('abortGateOwner');
      if (source && typeof source.emit === 'function') {
        const existing = (source as any)[ABORT_GATE_TAG];
        if (existing && typeof existing.setHooks === 'function') existing.setHooks(onBeforeEmit, onCheckAbort, 实例标识);
        else {
          let beforeHook = onBeforeEmit, checkHook = onCheckAbort, owner: symbol | null = 实例标识, foregroundEmitDepth = 0;
          originalEmit = source.emit;
          wrappedEmit = function (this: unknown, event: string, ...args: any[]) {
            if (event !== gacType || !isUserForegroundSend(args) || foregroundEmitDepth > 0) return originalEmit.call(this, event, ...args);
            beforeHook(); foregroundEmitDepth++;
            return (async () => {
              try {
                const result = await originalEmit.call(this, event, ...args);
                if (checkHook(args[1])) { const err = new Error('用户已中止事前校准，本次发送已取消。'); err.name = 'AbortError'; throw err; }
                return result;
              } finally { foregroundEmitDepth = Math.max(0, foregroundEmitDepth - 1); }
            })();
          };
          source.emit = wrappedEmit;
          (source as any)[ABORT_GATE_TAG] = {
            setHooks(b: () => void, c: (params: any) => boolean, id: symbol | null = null) { beforeHook = b; checkHook = c; owner = id; },
            isOwner: (id: symbol) => owner === id,
          };
        }
      }
      return () => {
        if (unwrapped) return;
        unwrapped = true; activeStopHandler = null;
        tryOr(() => doc?.removeEventListener('click', onCaptureClick, true), undefined);
        tryOr(() => stopEventHandle?.stop?.(), undefined);
        const gate = source && (source as any)[ABORT_GATE_TAG];
        if (gate && (!gate.isOwner || gate.isOwner(实例标识))) {
          if (originalEmit && source.emit === wrappedEmit) { source.emit = originalEmit; delete (source as any)[ABORT_GATE_TAG]; }
          else gate.setHooks(() => {}, () => false, null);
        }
      };
    },

    markSendAborted(options?: any): void { if (options && typeof options === 'object') abortedParams.add(options); else abortCurrentEmitFallback = true; },
    wasStoppedDuringCurrentSend: (): boolean => stoppedDuringCurrentEmit,

    beginStopButtonUi(onStop: () => void): () => void {
      activeStopHandler = onStop;
      const stopButton = getHostWindowSafe().document?.getElementById('mes_stop') as HTMLElement | null;
      const body = stopButton?.ownerDocument?.body;
      if (!stopButton || !body) return () => { if (activeStopHandler === onStop) activeStopHandler = null; };
      const prevDisplay = stopButton.style.display, prevGenerating = body.dataset.generating;
      stopButton.style.display = 'flex'; body.dataset.generating = 'true';
      let restored = false;
      return () => {
        if (restored) return;
        restored = true;
        if (activeStopHandler === onStop) activeStopHandler = null;
        tryOr(() => { stopButton.style.display = prevDisplay; if (prevGenerating === undefined) delete body.dataset.generating; else body.dataset.generating = prevGenerating; }, undefined);
      };
    },

    async proxyChatCompletion(payload: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
      const hostWin = getHostWindowSafe() as any;
      const baseHeaders = tryOr(() => { const h = getStContext()?.getRequestHeaders?.() ?? hostWin?.getRequestHeaders?.(); return h && typeof h === 'object' ? { ...h } : {}; }, {});
      const fetchFn: typeof fetch = typeof hostWin?.fetch === 'function' ? hostWin.fetch.bind(hostWin) : fetch;
      return fetchFn('/api/backends/chat-completions/generate', { method: 'POST', headers: { ...baseHeaders, 'Content-Type': 'application/json' }, cache: 'no-cache', body: JSON.stringify(payload), signal });
    },
  };
}

function createTavernHost(): Host {
  return {
    vars: { get: o => getVariables(o), update: (u, o) => updateVariablesWith(u, o), del: (p, o) => deleteVariable(p, o), insertOrAssign: (v, o) => insertOrAssignVariables(v, o), scriptId: () => getScriptId() },
    chat: {
      messages: (r, o) => getChatMessages(r, o), lastMessageId: () => getLastMessageId(),
      currentChatId: () => tryOr(() => SillyTavern.getCurrentChatId(), null),
      isGroupChat: () => tryOr(() => Boolean(getStContext()?.groupId ?? (SillyTavern as any)?.groupId), false),
      recallPlot: messageId => tryOr(() => {
        const chatArr = getStContext()?.chat ?? (SillyTavern as any)?.chat;
        const 楼 = Array.isArray(chatArr) ? chatArr[messageId] : undefined;
        const 原文 = 楼?.qrf_plot ?? 楼?.qrf_plot_tasks?.plotTask_merged_recall ?? 楼?.qrf_plot_tasks?.plot_task_recall;
        return typeof 原文 === 'string' ? 原文 : '';
      }, ''),
    },
    events: {
      onMessageReceived: l => eventOn(tavern_events.MESSAGE_RECEIVED, l),
      onMessageDeleted: l => eventOn(tavern_events.MESSAGE_DELETED, l),
      onMessageSwiped: l => eventOn(tavern_events.MESSAGE_SWIPED, l),
      onChatChanged: l => eventOn(tavern_events.CHAT_CHANGED, l),
      onGenerationAfterCommands: l => eventOn(tavern_events.GENERATION_AFTER_COMMANDS, l),
      onGenerationAfterCommandsLast: l => {
        if (typeof eventMakeLast === 'function') {
          try { return eventMakeLast(tavern_events.GENERATION_AFTER_COMMANDS, l); } catch { /* ignore */ }
        }
        return eventOn(tavern_events.GENERATION_AFTER_COMMANDS, l);
      },
      onGenerationStopped: l => eventOn(tavern_events.GENERATION_STOPPED, l),
    },
    preSend: createHostPreSend(),
    persona: { name: () => tryOr(() => getCurrentPersonaName() ?? null, null), description: () => tryOr(() => String(getPersona('current')?.description ?? ''), '') },
    model: { list: api => getModelList(api), raw: cfg => generateRaw(cfg), stop: id => stopGenerationById(id) },
    macros: { expand: text => substitudeMacros(text) },
    ejs: {
      prepareContext: async () => { if (typeof EjsTemplate === 'undefined' || typeof EjsTemplate.prepareContext !== 'function') throw Error('EjsTemplate 尚未就绪或未安装'); return EjsTemplate.prepareContext(); },
      evaluate: async (text, env) => {
        if (typeof EjsTemplate === 'undefined') return null;
        const 插件 = EjsTemplate as unknown as { evalTemplate?: (code: string, context?: Record<string, any>) => Promise<string> };
        const evalFn = typeof 插件.evalTemplate === 'function' ? 插件.evalTemplate : typeof EjsTemplate.evaltemplate === 'function' ? EjsTemplate.evaltemplate : null;
        return evalFn ? evalFn.call(EjsTemplate, text, env) : null;
      },
      syntaxError: async text => (typeof EjsTemplate === 'undefined' || typeof EjsTemplate.getSyntaxErrorInfo !== 'function' ? '' : EjsTemplate.getSyntaxErrorInfo(text)),
    },
    acu: { tables: () => tryOr(() => ((window.parent as any)?.AutoCardUpdaterAPI ?? (window as any).AutoCardUpdaterAPI)?.exportTableAsJson?.(), undefined) },
    inject: { inject: p => injectPrompts(p), uninject: ids => uninjectPrompts(ids) },
    worldbook: {
      boundNames: () => tryOr(() => { const 绑定 = getCharWorldbookNames('current'); return { primary: 绑定?.primary ?? null, additional: [...(绑定?.additional ?? [])] }; }, { primary: null, additional: [] }),
      chatName: () => tryOr(() => getChatWorldbookName('current') ?? null, null),
      globalNames: () => tryOr(() => [...(getGlobalWorldbookNames() ?? [])], []),
      entries: name => getWorldbook(name),
      update: async (name, updater) => { await updateWorldbookWith(name, updater); },
      create: async (name, entries) => { await createWorldbookEntries(name, entries); },
      remove: async (name, predicate) => { await deleteWorldbookEntries(name, predicate); },
      getOrCreateChat: name => getOrCreateChatWorldbook('current', name),
    },
  };
}

let current: Host = createTavernHost();
const useHost = (): Host => current;
const injectHostForTest = (next: Partial<Host>) => { current = { ...current, ...next }; };

export { createTavernHost, injectHostForTest, useHost };
export type { Host, HostAcu, HostChat, HostEjs, HostEvents, HostInject, HostMacros, HostModel, HostPersona, HostPreSend, HostVars, HostWorldbook };
