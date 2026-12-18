<script lang="ts">
    import { onMount } from "svelte";
    import Feedback from "./Feedback.svelte";
    import StructuredFeedback from "./StructuredFeedback.svelte";
    import MessageText from "./MessageText.svelte";
    import Attachment from "./Attachment.svelte";
    import EmbeddedMessage from "./EmbeddedMessage.svelte";
    import ConversationFeedback from "./ConversationFeedback.svelte";
    import Logo from "./Logo.svelte";
    import { SpeechInput, SpeechOutput, type RecognitionConstructor, type Utterance, type UtteranceConstructor } from "./speech";
    import { referenceImages, safeHttpUrl } from "./urls";
    import { resolveWidgetOptions, type WidgetOptions } from "./options";
    import { mergeHistory, messageRenderKey, waitingForReply } from "./history";
    import { recalledPrompt } from "./composer";
    import { widgetHistoryConfirmation, widgetLanguage, widgetText, type WidgetLanguage } from "./i18n";
    import beepAudio from "../../../assets/audio/beep.mp3";
    import beepOutAudio from "../../../assets/audio/beepOut.mp3";
    import { scopedCustomCss } from "./custom-css";
    import { groupFeedback } from "./feedback-groups";
    import { visibleLayers } from "./visible-layers";
    import { isMobileLandscape } from "./viewport";
    import {
        ChatTransport, deleteConversations, downloadConversations, getWidgetUserId,
        loadConversations, loadMessages, loadWidgetConfig, renameConversation,
        type ChatConnection, type Conversation, type FileUploadRequest, type WidgetMessage,
    } from "./transport";

    let {
        widgetId = "", wsOrigin, apiOrigin = "", widgetUserId = "", initialConversationId = "",
        authToken = "", fsmDef = "", initialConversationMetadata = "", stateOverride = "",
        attributes = {},
    }: {
        widgetId?: string; wsOrigin: string; apiOrigin?: string; widgetUserId?: string;
        initialConversationId?: string; authToken?: string; fsmDef?: string;
        initialConversationMetadata?: string; stateOverride?: string;
        attributes?: WidgetOptions;
    } = $props();
    let connection = $state<ChatConnection>();
    let transport: ChatTransport | undefined;
    let speech: SpeechInput | undefined;
    let beepOn: HTMLAudioElement | undefined;
    let beepOff: HTMLAudioElement | undefined;
    let speechOutput: SpeechOutput | undefined;
    let conversations = $state<Conversation[]>([]);
    let messages = $state<WidgetMessage[]>([]);
    const feedbackGroups = $derived(groupFeedback(messages));
    let title = $state("Chat");
    let language = $state<WidgetLanguage>("en");
    let subtitle = $state("");
    let draft = $state("");
    let viewportWidth = $state(1024);
    let viewportHeight = $state(768);
    let blockMobileLandscape = $state(false);
    const landscapeBlocked = $derived(blockMobileLandscape && isMobileLandscape(viewportWidth, viewportHeight));
    let promptIndex = -1;
    let connected = $state(false);
    let busy = $state(true);
    let error = $state("");
    let currentId = $state("");
    let historyOpen = $state(true);
    let selectedIds = $state<string[]>([]);
    let editingId = $state("");
    let editingName = $state("");
    let historyAction = $state<"delete" | "download" | "">("");
    let historyBusy = $state(false);
    let enableLogout = $state(false);
    let opened = $state(false);
    let maximized = $state(true);
    let fullScreen = $state(false);
    let fitToParent = $state(false);
    let onlyChat = $state(false);
    let noMenu = $state(false);
    let noMaximize = $state(false);
    let noFeedbackToast = $state(false);
    let noCopyToClipboard = $state(false);
    let enableConversationFeedback = $state(false);
    let stickInputPrompt = $state(false);
    let splitScreenUrl = $state<string | null>(null);
    let iframeTakeover = $state(false);
    let iframeDelay = 0;
    let takeoverTimer: ReturnType<typeof setTimeout> | undefined;
    let feedbackToast = $state(false);
    let feedbackToastTimer: ReturnType<typeof setTimeout> | undefined;
    let splitWidth = $state(50);
    let candidateElement = $state<HTMLElement>();
    let hostElement: HTMLElement | undefined;
    let splitOverride = false;
    let resizeStart: { x: number; width: number } | undefined;
    let speechEnabled = $state(false);
    let transcribing = $state(false);
    let ttsAvailable = $state(false);
    let ttsEnabled = $state(false);
    let dark = $state(false);
    let allowDark = $state(true);
    let hideSources = $state(false);
    let sourcesFirst = $state(false);
    let enableResend = $state(false);
    let showToolMessages = $state(false);
    let notRenderableStackTypes = $state<string[]>([]);
    let conversationClosed = $state(false);
    let restoringHistory = $state(false);
    let awaitingReply = $state(false);
    let allowAttachments = $state(true);
    let previewMode = $state(false);
    let embeddedTypes = $state<Record<string, {
        src?: string; scrolling?: string; fullWidth?: boolean;
        mobileNoMargins?: boolean; desktopNoMargins?: boolean; noPadding?: boolean;
        dynamicHeight?: boolean; messages?: string[];
    }>>({});
    let scope = $state("");
    let log = $state<HTMLElement>();
    let selectionGeneration = 0;
    let brokerHasReplied = false;
    let restorePoint: {
        id: string; messages: WidgetMessage[]; draft: string; promptIndex: number; historyOpen: boolean;
        awaitingReply: boolean; conversationClosed: boolean; brokerHasReplied: boolean;
    } | undefined;
    const notifyMessages = () => document.dispatchEvent(
        new CustomEvent("chatfaq-messages-change", { detail: messages }),
    );

    /** Keep iframe follow-ups local and unique even if rotation recreates the frame. */
    function showIframeMessages(sourceId: string, texts: string[]) {
        if (messages.some((entry) => entry.iframe_source_stack_id === sourceId)) return;
        messages = [...messages, ...texts.map((text): WidgetMessage => ({
            stack_id: crypto.randomUUID(),
            sender: { type: "bot", platform: "WS" },
            stack: [{ type: "message", payload: { content: text } }],
            iframe_source_stack_id: sourceId,
            last: true,
        }))];
        notifyMessages();
        log?.scrollTo({ top: log.scrollHeight });
    }

    /** A broker may stream updates for one stack; replace by stack_id, as Vue does. */
    function receive(message: WidgetMessage) {
        // Cawl's broker controls the iframe takeover; the old prop alone never triggered it.
        if (!iframeTakeover && !takeoverTimer
            && message.stack?.some((layer) => layer.type === "showIframeFullScreen")) {
            takeoverTimer = setTimeout(() => {
                iframeTakeover = true;
                takeoverTimer = undefined;
            }, iframeDelay * 1000);
        }
        const firstBrokerReply = message.sender?.type === "bot" && !brokerHasReplied;
        if (message.sender?.type === "bot") brokerHasReplied = true;
        const index = message.stack_id
            ? messages.findIndex((entry) => entry.stack_id === message.stack_id)
            : -1;
        messages = index < 0
            ? [...messages, message]
            : messages.map((entry, position) => position === index ? message : entry);
        if (message.stack?.[0]?.type === "close_conversation") conversationClosed = true;
        awaitingReply = waitingForReply(messages);
        notifyMessages();
        if (firstBrokerReply && connection) {
            const id = currentId;
            const generation = selectionGeneration;
            void loadConversations(connection).then((items) => {
                if (currentId === id && generation === selectionGeneration) conversations = items;
            }).catch((reason) => {
                if (currentId === id && generation === selectionGeneration) error = String(reason);
            });
        }
        const dataLayer = (window as Window & { dataLayer?: unknown }).dataLayer;
        if (message.stack?.[0]?.type === "gtm_tag" && Array.isArray(dataLayer)) {
            dataLayer.push(message.stack[0].payload);
        }
        if (message.sender?.type === "bot") {
            for (const layer of message.stack ?? []) {
                if (["message", "message_chunk", "text"].includes(layer.type) && typeof layer.payload?.content === "string") {
                    speechOutput?.push(message.stack_id, layer.payload.content, message.last_chunk === true || message.last === true);
                }
            }
        }
        queueMicrotask(() => log?.scrollTo({ top: log.scrollHeight }));
    }

    /** Keep async history responses from an older selection out of the active chat. */
    async function selectConversation(item: Conversation) {
        resetTakeover();
        const id = String(item.platform_conversation_id);
        // Keep the last usable chat even when another history selection is still loading.
        restorePoint ??= {
            id: currentId, messages, draft, promptIndex, historyOpen,
            awaitingReply, conversationClosed, brokerHasReplied,
        };
        const generation = ++selectionGeneration;
        currentId = id;
        error = "";
        historyOpen = false;
        messages = [];
        promptIndex = -1;
        draft = "";
        conversationClosed = false;
        restoringHistory = true;
        awaitingReply = false;
        brokerHasReplied = false;
        notifyMessages();
        speechOutput?.reset();
        transport?.switchConversation(id);
        try {
            const history = await loadMessages(connection!, item);
            if (currentId === id && generation === selectionGeneration) {
                messages = mergeHistory(history, messages);
                awaitingReply = waitingForReply(messages);
                brokerHasReplied = messages.some((entry) => entry.sender?.type === "bot");
                conversationClosed = messages.some((entry) => entry.stack?.[0]?.type === "close_conversation");
                notifyMessages();
                restoringHistory = false;
                restorePoint = undefined;
            }
        } catch (reason) {
            if (currentId === id && generation === selectionGeneration) {
                const previous = restorePoint;
                restorePoint = undefined;
                if (previous) {
                    currentId = previous.id;
                    messages = previous.messages;
                    draft = previous.draft;
                    promptIndex = previous.promptIndex;
                    historyOpen = previous.historyOpen;
                    awaitingReply = previous.awaitingReply;
                    conversationClosed = previous.conversationClosed;
                    brokerHasReplied = previous.brokerHasReplied;
                    transport?.switchConversation(previous.id);
                    notifyMessages();
                }
                restoringHistory = false;
                error = String(reason);
            }
        }
    }

    function newConversation() {
        resetTakeover();
        const id = String(Math.floor(Math.random() * 1_000_000_000));
        ++selectionGeneration;
        restorePoint = undefined;
        currentId = id;
        error = "";
        historyOpen = false;
        messages = [];
        promptIndex = -1;
        draft = "";
        conversationClosed = false;
        restoringHistory = false;
        awaitingReply = false;
        brokerHasReplied = false;
        notifyMessages();
        speechOutput?.reset();
        transport?.switchConversation(id);
    }

    /** Keep iframe resizing local to this widget and bound it to Vue's 20–80% range. */
    function resizeSplit(event: PointerEvent) {
        if (!resizeStart || !candidateElement) return;
        const available = candidateElement.clientWidth - (historyOpen && viewportWidth > 600 ? 260 : 0) - 8;
        splitWidth = Math.max(20, Math.min(80,
            resizeStart.width + (event.clientX - resizeStart.x) / available * 100));
    }

    function stopSplitResize() {
        resizeStart = undefined;
        window.removeEventListener("pointermove", resizeSplit);
        window.removeEventListener("pointerup", stopSplitResize);
        window.removeEventListener("pointercancel", stopSplitResize);
    }

    function startSplitResize(event: PointerEvent) {
        if (!candidateElement) return;
        event.preventDefault();
        resizeStart = { x: event.clientX, width: splitWidth };
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        window.addEventListener("pointermove", resizeSplit);
        window.addEventListener("pointerup", stopSplitResize);
        window.addEventListener("pointercancel", stopSplitResize);
    }

    function resizeSplitWithKeyboard(event: KeyboardEvent) {
        const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        if (!direction) return;
        event.preventDefault();
        splitWidth = Math.max(20, Math.min(80, splitWidth + direction * 5));
    }

    /** Match Vue's observed attribute without remounting and dropping chat state. */
    function updateSplitScreen(value: unknown) {
        splitOverride = true;
        splitWidth = 50;
        splitScreenUrl = safeHttpUrl(value, window.location.origin);
        if (!splitScreenUrl) resetTakeover();
    }

    /** A new conversation or removed iframe must not inherit a pending broker takeover. */
    function resetTakeover() {
        clearTimeout(takeoverTimer);
        takeoverTimer = undefined;
        iframeTakeover = false;
    }

    /** Show Vue's feedback confirmation unless the Cawl-specific opt-out is set. */
    function notifyFeedbackSent() {
        if (noFeedbackToast) return;
        feedbackToast = true;
        clearTimeout(feedbackToastTimer);
        feedbackToastTimer = setTimeout(() => (feedbackToast = false), 3000);
    }

    /** Reset at the message before the selected human turn, as Vue does. */
    function resend(index: number) {
        const previous = messages[index - 1];
        if (!enableResend || !previous || typeof previous.id !== "number") return;
        try {
            transport?.reset(String(previous.id));
            speechOutput?.reset();
            messages = messages.slice(0, index);
            conversationClosed = false;
            awaitingReply = false;
            notifyMessages();
        } catch (reason) {
            error = String(reason);
        }
    }

    /** A conversation is created by the first broker reply, not by opening the socket. */
    async function toggleHistory() {
        if (noMenu) return;
        historyOpen = !historyOpen;
        if (!historyOpen || !connection) return;
        try {
            conversations = await loadConversations(connection);
        } catch (reason) {
            error = String(reason);
        }
    }

    /** Keep selection separate from opening a conversation, as in the Vue menu. */
    function selectHistoryId(id: string, checked: boolean) {
        selectedIds = checked ? [...selectedIds, id] : selectedIds.filter((value) => value !== id);
    }

    function startHistoryAction(action: "delete" | "download") {
        if (!selectedIds.length) selectedIds = conversations.map((item) => String(item.id));
        historyAction = action;
    }

    function cancelHistoryAction() {
        historyAction = "";
        if (selectedIds.length === conversations.length) selectedIds = [];
    }

    async function saveConversationName(item: Conversation) {
        if (!connection || previewMode || !editingName.trim() || historyBusy) return;
        historyBusy = true;
        try {
            await renameConversation(connection, item.id, editingName.trim());
            conversations = conversations.map((entry) => entry.id === item.id
                ? { ...entry, name: editingName.trim() } : entry);
            editingId = "";
        } catch (reason) {
            error = String(reason);
        } finally {
            historyBusy = false;
        }
    }

    async function confirmHistoryAction() {
        if (!connection || !historyAction || historyBusy || previewMode) return;
        const ids = (selectedIds.length ? selectedIds : conversations.map((item) => String(item.id)));
        if (!ids.length) { historyAction = ""; return; }
        historyBusy = true;
        try {
            if (historyAction === "delete") {
                await deleteConversations(connection, ids);
                conversations = await loadConversations(connection);
                selectedIds = [];
                if (!conversations.some((item) => String(item.platform_conversation_id) === currentId)) {
                    newConversation();
                }
            } else {
                const { blob, filename } = await downloadConversations(connection, ids);
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement("a");
                anchor.href = url;
                anchor.download = filename;
                document.body.append(anchor);
                anchor.click();
                anchor.remove();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                selectedIds = [];
            }
            historyAction = "";
        } catch (reason) {
            error = String(reason);
        } finally {
            historyBusy = false;
        }
    }

    function send() {
        if (!draft.trim() || !transport || !connected || restoringHistory || awaitingReply || conversationClosed) return;
        try {
            const message = transport.sendText(draft.trim());
            error = "";
            receive(message);
            awaitingReply = true;
            draft = "";
            promptIndex = -1;
        } catch (reason) {
            error = String(reason);
        }
    }

    /** Enter sends; recall only at a text boundary so normal caret movement survives. */
    function promptKeydown(event: KeyboardEvent) {
        if (event.isComposing) return;
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            send();
            return;
        }
        const input = event.currentTarget as HTMLTextAreaElement;
        const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
        const atEnd = input.selectionStart === draft.length && input.selectionEnd === draft.length;
        const direction = event.key === "ArrowUp" && atStart ? "previous"
            : event.key === "ArrowDown" && atEnd ? "next" : null;
        if (!direction) return;
        const recalled = recalledPrompt(messages, promptIndex, direction);
        if (!recalled) return;
        event.preventDefault();
        draft = recalled.text;
        promptIndex = recalled.index;
    }

    /** Upload only in response to a broker-provided, signed file request. */
    async function upload(event: Event, request: FileUploadRequest) {
        const input = event.currentTarget as HTMLInputElement;
        const files = Array.from(input.files ?? []);
        try {
            if (files.length && transport && connected && !restoringHistory && !awaitingReply && !conversationClosed) {
                error = "";
                receive(await transport.sendFiles(files, request));
                awaitingReply = true;
            }
        } catch (reason) {
            error = String(reason);
        } finally {
            input.value = "";
        }
    }

    onMount(() => {
        let disposed = false;
        let themeStyle: HTMLStyleElement | undefined;
        let customStyle: HTMLStyleElement | undefined;
        function requestedText(event: Event) {
            const detail = (event as CustomEvent<unknown>).detail;
            if (typeof detail === "string" && !restoringHistory) {
                draft = detail;
                send();
            }
        }
        function requestedMessage(event: Event) {
            const detail = (event as CustomEvent<WidgetMessage["stack"]>).detail;
            if (!Array.isArray(detail) || !transport || !connected || restoringHistory || awaitingReply || conversationClosed) return;
            try {
                error = "";
                receive(transport.sendStack(detail));
                awaitingReply = true;
            } catch (reason) { error = String(reason); }
        }
        document.addEventListener("request-text-message-send", requestedText);
        document.addEventListener("request-message-send", requestedMessage);
    const embed = hostElement?.closest("chatfaq-svelte-widget, chatfaq-widget");
        const onSplitChange = (event: Event) => updateSplitScreen((event as CustomEvent<unknown>).detail);
        embed?.addEventListener("chatfaq-split-screen-change", onSplitChange);
        if (embed && embed.getAttribute("data-split-screen-iframe") !== (attributes.splitScreenIframe ?? null)) {
            updateSplitScreen(embed?.getAttribute("data-split-screen-iframe"));
        }
        scope = `candidate-${crypto.randomUUID()}`;
        async function initialize() {
            try {
                // Honor embed layout even when fetching its configuration fails.
                fullScreen = attributes.fullScreen === true || attributes.fullScreen === "";
                fitToParent = attributes.fitToParent === true || attributes.fitToParent === "";
                if (fullScreen || fitToParent) opened = true;
                const backend = apiOrigin || window.location.origin;
                const config = widgetId ? await loadWidgetConfig(backend, widgetId, authToken || undefined) : {};
                if (disposed) return;
                const options = resolveWidgetOptions(config, attributes);
                language = widgetLanguage(options.lang);
                title = String(options.title || config.name || "Chat");
                subtitle = String(options.subtitle || "");
                fullScreen = options.fullScreen === true;
                fitToParent = options.fitToParent === true;
                onlyChat = options.onlyChat === true;
                noMenu = options.noMenu === true;
                noMaximize = options.noMaximize === true;
                noFeedbackToast = options.noFeedbackToast === true;
                noCopyToClipboard = options.noCopyToClipboard === true;
                enableConversationFeedback = options.enableConversationFeedback === true;
                blockMobileLandscape = options.blockMobileLandscape === true;
                const delay = Number(options.showIframeFullScreenDelaySeconds);
                iframeDelay = Number.isFinite(delay) && delay > 0 ? Math.min(delay, 2147483) : 0;
                stickInputPrompt = options.stickInputPrompt === true;
                if (!splitOverride) splitScreenUrl = safeHttpUrl(options.splitScreenIframe, window.location.origin);
                opened = fullScreen || fitToParent;
                maximized = !fullScreen && options.startSmallMode !== true;
                historyOpen = !onlyChat && !noMenu && options.startWithHistoryClosed !== true && window.innerWidth > 600;
                hideSources = options.hideSources === true;
                sourcesFirst = options.sourcesFirst === true;
                enableResend = options.enableResend === true;
                showToolMessages = options.showToolMessages === true;
                allowDark = options.disableDayNightMode !== true;
                enableLogout = options.enableLogout === true;
                allowAttachments = options.allowAttachments === true;
                previewMode = options.previewMode === true;
                notRenderableStackTypes = Array.isArray(options.notRenderableStackTypes)
                    ? options.notRenderableStackTypes.filter((value): value is string => typeof value === "string") : [];
                embeddedTypes = typeof options.customIFramedMsgs === "object" && options.customIFramedMsgs
                     ? options.customIFramedMsgs as typeof embeddedTypes : {};
                themeStyle = document.createElement("style");
                // Backend CSS is written for :root. Never let a candidate's
                // theme overwrite another widget or the host document.
                themeStyle.textContent = String(options.css ?? "").replaceAll(
                    ":root", `.candidate-host[data-chatfaq-theme-scope="${scope}"]`,
                );
                document.head.append(themeStyle);
                if (typeof options.customCss === "string" && options.customCss.trim()) {
                    customStyle = document.createElement("style");
                    customStyle.textContent = scopedCustomCss(options.customCss, scope);
                    document.head.append(customStyle);
                    // A closing brace in custom CSS must not escape @scope and style the host page.
                    const rules = customStyle.sheet?.cssRules;
                    if (rules?.length !== 1 || !rules[0].cssText.startsWith("@scope")) {
                        customStyle.remove();
                        customStyle = undefined;
                        error = "Custom CSS could not be scoped";
                    }
                }
                currentId = String(options.conversationId || initialConversationId || Math.floor(Math.random() * 1_000_000_000));
                const metadata = options.initialConversationMetadata ?? (initialConversationMetadata ? JSON.parse(initialConversationMetadata) : {});
                if (!metadata || Array.isArray(metadata) || typeof metadata !== "object") {
                    throw new Error("Initial conversation metadata must be an object");
                }
                connection = {
                    apiOrigin: backend,
                    wsOrigin: String(options.chatfaqWs || wsOrigin),
                    fsmDef: String(options.fsmDef || fsmDef || ""),
                    userId: String(options.userId || widgetUserId || getWidgetUserId()),
                    conversationId: currentId,
                    metadata,
                    token: String(options.authToken || authToken || "") || undefined,
                    stateOverride: typeof options.stateOverride === "object" && options.stateOverride !== null
                        ? JSON.stringify(options.stateOverride)
                        : String(options.stateOverride || stateOverride || "") || undefined,
                };
                if (previewMode) {
                    connected = true;
                    messages = [{
                        stack_id: "preview-bot", stack: [{ type: "text", payload: { content: "Lorem ipsum dolor sit amet." } }],
                        sender: { type: "bot" }, last: true,
                    }];
                    notifyMessages();
                    return;
                }
                if (!connection.fsmDef) throw new Error("Widget has no FSM definition");
                transport = new ChatTransport(
                    connection,
                    receive,
                    (status) => { connected = status; },
                    (message) => { error = message; },
                );
                if (options.conversationId || initialConversationId) {
                    try {
                        conversations = await loadConversations(connection);
                        const selected = conversations.find((item) =>
                            String(item.platform_conversation_id) === currentId);
                        if (selected) {
                            messages = mergeHistory(await loadMessages(connection, selected), messages);
                            awaitingReply = waitingForReply(messages);
                            brokerHasReplied = messages.some((entry) => entry.sender?.type === "bot");
                            conversationClosed = messages.some((entry) => entry.stack?.[0]?.type === "close_conversation");
                            notifyMessages();
                        }
                    } catch (reason) {
                        if (!disposed) error = String(reason);
                    }
                }
                if (disposed) return;
                transport.connect();
                if (!options.conversationId && !initialConversationId) {
                    try {
                        conversations = await loadConversations(connection);
                    } catch (reason) {
                        if (!disposed) error = String(reason);
                    }
                }
                if (options.speechSynthesis === true && window.speechSynthesis && window.SpeechSynthesisUtterance) {
                    ttsAvailable = true;
                    ttsEnabled = options.speechSynthesisEnabledByDefault === true;
                    speechOutput = new SpeechOutput({
                        getVoices: () => window.speechSynthesis.getVoices(),
                        speak: (utterance: Utterance) => window.speechSynthesis.speak(utterance as SpeechSynthesisUtterance),
                        cancel: () => window.speechSynthesis.cancel(),
                    }, window.SpeechSynthesisUtterance as UtteranceConstructor, {
                        enabled: ttsEnabled,
                        pitch: Number(options.speechSynthesisPitch) || 1,
                        rate: Number(options.speechSynthesisRate) || 1,
                        voices: String(options.speechSynthesisVoices || ""),
                    });
                }
                if (options.speechRecognition === true) {
                    const speechWindow = window as Window & {
                        SpeechRecognition?: RecognitionConstructor;
                        webkitSpeechRecognition?: RecognitionConstructor;
                    };
                    const factory = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
                    if (factory) {
                        if (options.speechRecognitionBeep === true) {
                            beepOn = new Audio(beepAudio);
                            beepOff = new Audio(beepOutAudio);
                        }
                        speechEnabled = true;
                        const alwaysOn = options.speechRecognitionAlwaysOn === true;
                        speech = new SpeechInput(factory, {
                            lang: String(options.speechRecognitionLang || "en-US"),
                            interim: options.speechRecognitionInterimResults === true,
                            autoSend: options.speechRecognitionAutoSend === true || alwaysOn,
                            alwaysOn,
                            phrase: alwaysOn ? undefined : String(options.speechRecognitionPhraseActivation || "") || undefined,
                        }, (text) => { draft = text; }, send,
                        (active) => {
                            transcribing = active;
                            const cue = active ? beepOn : beepOff;
                            if (cue) void cue.play().catch(() => {});
                            if (active) speechOutput?.reset();
                        },
                        (message) => {
                            error = message;
                            if (message === "Microphone access denied") speechEnabled = false;
                        });
                    }
                }
            } catch (reason) {
                if (!disposed) error = String(reason);
            } finally {
                if (!disposed) busy = false;
            }
        }
        void initialize();
        return () => {
            disposed = true;
            resetTakeover();
            clearTimeout(feedbackToastTimer);
            stopSplitResize();
            document.removeEventListener("request-text-message-send", requestedText);
            document.removeEventListener("request-message-send", requestedMessage);
            embed?.removeEventListener("chatfaq-split-screen-change", onSplitChange);
            speech?.dispose();
            beepOn?.pause();
            beepOff?.pause();
            speechOutput?.dispose();
            transport?.dispose();
            themeStyle?.remove();
            customStyle?.remove();
        };
    });
</script>

<svelte:window bind:innerWidth={viewportWidth} bind:innerHeight={viewportHeight} />

<div bind:this={hostElement} class="candidate-host" class:fit-to-parent={fitToParent} data-chatfaq-theme-scope={scope}>
{#if opened}
{#if landscapeBlocked}
<div class="landscape-notice" role="alert">
    <strong>{widgetText(language, "landscapewarning")}</strong>
    <p>{widgetText(language, "portraitinstruction")}</p>
</div>
{:else}
<section bind:this={candidateElement} class="candidate" class:dark class:full-screen={fullScreen} class:fit-to-parent={fitToParent}
    class:maximized class:history-open={historyOpen} class:only-chat={onlyChat}
    class:stick-input-prompt={stickInputPrompt} class:split-screen={!!splitScreenUrl}
    class:iframe-takeover={!!splitScreenUrl && iframeTakeover}
    style:--split-ratio={splitWidth / 100}
    aria-label="ChatFAQ widget">
    <div class="conversation-pane chat-wrapper">
    {#if !onlyChat}<header>
        {#if !noMenu}<button class="history-toggle" type="button" aria-label={widgetText(language, "showhistory")}
            aria-expanded={historyOpen} onclick={() => void toggleHistory()}>
            {#if historyOpen}
                <svg class="desktop-arrow" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M5.5 5L11.7929 11.2929C12.1834 11.6834 12.1834 12.3166 11.7929 12.7071L5.5 19M13.5 5L19.7929 11.2929C20.1834 11.6834 20.1834 12.3166 19.7929 12.7071L13.5 19" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                <svg class="mobile-arrow" width="20" height="20" viewBox="0 0 16 17" fill="none" aria-hidden="true">
                    <path d="M12.6667 13.166L8.70711 9.20646C8.31658 8.81593 8.31658 8.18277 8.70711 7.79224L12.6667 3.83268M7.33317 13.166L3.37361 9.20646C2.98309 8.81593 2.98309 8.18277 3.37361 7.79224L7.33317 3.83268" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
            {:else}
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M5 17H19M5 12H19M5 7H19" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
            {/if}
        </button>{/if}
        <div class="header-text">
            <strong>{title}</strong>
            {#if subtitle}<span>{subtitle}</span>{/if}
        </div>
        {#if enableConversationFeedback}
            {#key currentId}
                <ConversationFeedback {connection} conversationId={currentId} {language} {previewMode} />
            {/key}
        {/if}
        {#if !fullScreen && !noMaximize}
            <button class="size-toggle" type="button" aria-label={widgetText(language, maximized ? "minimize" : "maximize")}
                onclick={() => (maximized = !maximized)}>
                {#if maximized}
                    <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                        <path d="M19.1978 9V12.735C19.1978 13.0178 19.3101 13.2891 19.5101 13.4891C19.7101 13.6891 19.9814 13.8015 20.2643 13.8015H23.9971M23.9978 20.201H20.2643C19.9814 20.201 19.7101 20.3134 19.5101 20.5134C19.3101 20.7134 19.1978 20.9847 19.1978 21.2676V25.0004M12.7987 24.9983V21.2676C12.7987 20.9847 12.6863 20.7134 12.4863 20.5134C12.2863 20.3134 12.015 20.201 11.7321 20.201H8M8 13.8015H11.7321C12.015 13.8015 12.2863 13.6891 12.4863 13.4891C12.6863 13.2891 12.7987 13.0178 12.7987 12.735V9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                {:else}
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M16.8 10.4819V8.24074C16.8 8.07101 16.7326 7.90823 16.6126 7.78821C16.4926 7.66819 16.3298 7.60077 16.1601 7.60077H13.9202M13.9202 17.2006H16.1601C16.3298 17.2006 16.4926 17.1332 16.6126 17.0132C16.7326 16.8932 16.8 16.7304 16.8 16.5606V14.322M7.20038 14.322V16.5619C7.20038 16.7317 7.2678 16.8944 7.38782 17.0145C7.50784 17.1345 7.67062 17.2019 7.84035 17.2019H10.0803M10.0803 7.60077H7.84035C7.67062 7.60077 7.50784 7.66819 7.38782 7.78821C7.2678 7.90823 7.20038 8.07101 7.20038 8.24074V10.4819" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                {/if}
            </button>
        {/if}
        {#if !fullScreen}
            <button class="close-widget" type="button" aria-label={widgetText(language, "close")} onclick={() => (opened = false)}>
                <svg width="24" height="25" viewBox="0 0 24 25" fill="none" aria-hidden="true">
                    <path d="M19 10.5L12 16.5L5 10.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
            </button>
        {/if}
    </header>{/if}
    {#if historyOpen && !noMenu}
        <nav aria-label={widgetText(language, "conversationhistory")}>
            <button class="new-conversation" type="button" onclick={newConversation} disabled={busy}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M4 8H12M8 12V4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                <span>{widgetText(language, "newconversation")}</span>
            </button>
            <div class="history-list">
            {#each conversations as item (item.id)}
                <div class="history-entry">
                    <label>
                        <input type="checkbox" aria-label={`Select ${item.name || `Conversation ${item.id}`}`}
                            checked={selectedIds.includes(String(item.id))}
                            onchange={(event) => selectHistoryId(String(item.id), event.currentTarget.checked)} />
                    </label>
                    {#if editingId === String(item.id)}
                        <form class="rename" onsubmit={(event) => { event.preventDefault(); void saveConversationName(item); }}>
                            <input aria-label={widgetText(language, "conversationname")} bind:value={editingName} disabled={historyBusy} />
                            <button type="submit" aria-label={widgetText(language, "save")} disabled={!editingName.trim() || historyBusy}>
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                    <path d="M4 8.0003L6.82843 10.8287L12.4853 5.17188" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                            </button>
                            <button type="button" aria-label={widgetText(language, "cancel")} onclick={() => (editingId = "")}>
                                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                    <path d="M10.6668 10.6673L5.3335 5.33398M10.6668 5.33398L5.3335 10.6673" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                                </svg>
                            </button>
                        </form>
                    {:else}
                        <button type="button" aria-current={currentId === String(item.platform_conversation_id) ? "page" : undefined}
                            onclick={() => void selectConversation(item)}>{item.name || `Conversation ${item.id}`}</button>
                        <button class="rename-trigger" type="button" aria-label={`${widgetText(language, "rename")} ${item.name || `Conversation ${item.id}`}`}
                            onclick={() => { editingId = String(item.id); editingName = item.name ?? ""; }}>
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                <path d="M2.6665 13.3339H5.33317L12.8618 5.80529C13.1221 5.54494 13.1221 5.12283 12.8618 4.86248L11.1379 3.13862C10.8776 2.87827 10.4554 2.87827 10.1951 3.13862L2.6665 10.6672V13.3339Z M8 5.33398L10.6667 8.00065" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                        </button>
                    {/if}
                </div>
            {:else}
                <p>{widgetText(language, "noprevious")}</p>
            {/each}
            </div>
            <div class="history-footer">
            {#if ttsAvailable && !selectedIds.length}
                <button class="voice-toggle" type="button" aria-pressed={ttsEnabled} onclick={() => {
                    ttsEnabled = !ttsEnabled;
                    speechOutput?.setEnabled(ttsEnabled);
                }}>
                    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path d="M16.6667 10V10.8333C16.6667 14.5152 13.6819 17.5 10 17.5C6.31814 17.5 3.33337 14.5152 3.33337 10.8333V10M10 14.1667C8.15909 14.1667 6.66671 12.6743 6.66671 10.8333V5.83333C6.66671 3.99238 8.15909 2.5 10 2.5C11.841 2.5 13.3334 3.99238 13.3334 5.83333V10.8333C13.3334 12.6743 11.841 14.1667 10 14.1667Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                    {widgetText(language, ttsEnabled ? "disablespeech" : "enablespeech")}
                </button>
            {/if}
            {#if allowDark && !selectedIds.length}<button type="button" aria-pressed={dark} onclick={() => (dark = !dark)}>
                {#if dark}
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M8.00008 11.3337C9.84103 11.3337 11.3334 9.84127 11.3334 8.00033C11.3334 6.15938 9.84103 4.66699 8.00008 4.66699C6.15913 4.66699 4.66675 6.15938 4.66675 8.00033C4.66675 9.84127 6.15913 11.3337 8.00008 11.3337ZM8 2.66634V1.33301M8 13.333V14.6663M4.27606 4.27582L3.33325 3.33301M11.8185 11.8183L12.7613 12.7611M2.66659 8H1.33325M13.3333 8H14.6666M11.8185 4.27582L12.7613 3.33301M4.27606 11.8183L3.33325 12.7611" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                {:else}
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M13.7429 9.7427C13.1913 9.90987 12.6062 9.99977 12 9.99977C8.68629 9.99977 6 7.31347 6 3.99977C6 3.39359 6.08989 2.80842 6.25707 2.25684C3.79338 3.00356 2 5.29223 2 7.99977C2 11.3135 4.68629 13.9998 8 13.9998C10.7075 13.9998 12.9962 12.2064 13.7429 9.7427Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                {/if}
                {widgetText(language, dark ? "showlightmode" : "showdarkmode")}
            </button>{/if}
            {#if conversations.length}
                <div class="history-actions">
                        <div class="history-action-row">
                            {#if historyAction === "delete"}
                                <span class="action-label" title={widgetHistoryConfirmation(language, "delete", selectedIds.length)}>
                                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                        <path d="M9.33325 6.66602V11.3327M6.66675 6.66602V11.3327M12 4H4V13.3333C4 13.7015 4.29848 14 4.66667 14H11.3333C11.7015 14 12 13.7015 12 13.3333V4ZM2.66675 4H13.3334M9.99992 2H5.99992C5.63173 2 5.33325 2.29848 5.33325 2.66667V4H10.6666V2.66667C10.6666 2.29848 10.3681 2 9.99992 2Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                                    </svg>
                                    {widgetText(language, "confirm")}
                                </span>
                                <button type="button" class="action-control" aria-label={widgetText(language, "confirm")} disabled={historyBusy} onclick={() => void confirmHistoryAction()}>✓</button>
                                <button type="button" class="action-control" aria-label={widgetText(language, "cancel")} disabled={historyBusy} onclick={cancelHistoryAction}>×</button>
                            {:else}
                                <button type="button" onclick={() => startHistoryAction("delete")}>
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                <path d="M9.33325 6.66602V11.3327M6.66675 6.66602V11.3327M12 4H4V13.3333C4 13.7015 4.29848 14 4.66667 14H11.3333C11.7015 14 12 13.7015 12 13.3333V4ZM2.66675 4H13.3334M9.99992 2H5.99992C5.63173 2 5.33325 2.29848 5.33325 2.66667V4H10.6666V2.66667C10.6666 2.29848 10.3681 2 9.99992 2Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                            {widgetText(language, selectedIds.length ? "deleteselected" : "clearhistory")}
                                </button>
                            {/if}
                        </div>
                        <div class="history-action-row">
                            {#if historyAction === "download"}
                                <span class="action-label" title={widgetHistoryConfirmation(language, "download", selectedIds.length)}>
                                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                        <path d="M4 14H12M8 2V11.3333M11.3334 8L8.00008 11.3333L4.66675 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                                    </svg>
                                    {widgetText(language, "confirm")}
                                </span>
                                <button type="button" class="action-control" aria-label={widgetText(language, "confirm")} disabled={historyBusy} onclick={() => void confirmHistoryAction()}>✓</button>
                                <button type="button" class="action-control" aria-label={widgetText(language, "cancel")} disabled={historyBusy} onclick={cancelHistoryAction}>×</button>
                            {:else}
                                <button type="button" onclick={() => startHistoryAction("download")}>
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                <path d="M4 14H12M8 2V11.3333M11.3334 8L8.00008 11.3333L4.66675 8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                            {widgetText(language, selectedIds.length ? "downloadselected" : "downloadhistory")}
                                </button>
                            {/if}
                        </div>
                </div>
            {/if}
            {#if enableLogout}
                <button type="button" onclick={() => document.dispatchEvent(new Event("chatfaq-logout"))}>
                    {widgetText(language, "logout")}
                </button>
            {/if}
            <div class="brand">Powered by <Logo /></div>
            </div>
        </nav>
    {/if}
    <div class="messages" role="log" aria-label={widgetText(language, "chatmessages")} aria-live="polite" bind:this={log}>
        {#if busy}<p>{widgetText(language, "loading")}</p>{/if}
        {#each messages as message, index (messageRenderKey(message, index))}
          {#if !feedbackGroups.attached.has(index)}
            {@const layers = visibleLayers(message.stack ?? [], notRenderableStackTypes, showToolMessages)}
            {@const firstType = layers[0]?.type}
            {@const iframeConfig = firstType === message.stack?.[0]?.type ? embeddedTypes[firstType] : undefined}
            {#if layers.length || feedbackGroups.byTarget.has(index)}
             <div class="message-entry stack-wrapper stacks" class:human={message.sender?.type === "human"}
                 class:rich={["file_upload", "file_download", "star_rating", "text_feedback"].includes(firstType)}
                 class:embedded-frame={!!iframeConfig?.src}
                 class:full-width={iframeConfig?.fullWidth === true}
                 class:mobile-no-margins={iframeConfig?.mobileNoMargins === true}
                 class:desktop-no-margins={iframeConfig?.desktopNoMargins === true}
                 class:no-padding={iframeConfig?.noPadding === true}
                 class:attachment-entry={firstType === "file_download"}
                class:uploaded-entry={firstType === "file_uploaded"}
                class:feedback-text={firstType === "text_feedback"}
                class:has-attached-feedback={feedbackGroups.byTarget.has(index)}>
                {#if iframeConfig?.src}
                <EmbeddedMessage source={iframeConfig.src} stack={layers} {maximized}
                    dynamicHeight={iframeConfig.dynamicHeight === true} messages={iframeConfig.messages}
                    onFollowUp={(texts) => showIframeMessages(messageRenderKey(message, index), texts)}
                    scrolling={iframeConfig.scrolling === "yes" || iframeConfig.scrolling === "no"
                        ? iframeConfig.scrolling : "auto"} />
                {:else}
              {#each layers as layer}
                {#if ["message", "message_chunk", "text"].includes(layer.type)}
                    {@const references = (layer.payload?.references as { knowledge_items?: Array<{ title?: string; url?: string }> } | undefined)?.knowledge_items}
                    {#snippet sourceLinks()}
                        <details class="references" open={sourcesFirst}>
                            <summary>
                                <span>{widgetText(language, "summarygeneratedfrom")}</span>
                                <span class="source-count">{references?.length} {widgetText(language, references?.length === 1 ? "source" : "sources")}
                                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                        <path d="M8 14C11.3137 14 14 11.3137 14 8C14 4.68629 11.3137 2 8 2C4.68629 2 2 4.68629 2 8C2 11.3137 4.68629 14 8 14Z M10 7.33398L8 9.33398L6 7.33398" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/>
                                    </svg>
                                </span>
                            </summary>
                            {#each references ?? [] as reference}
                                {@const url = safeHttpUrl(reference.url, window.location.origin)}
                                {#if url}<a href={url} target="_blank" rel="noopener noreferrer">{reference.title || url}</a>{/if}
                            {/each}
                        </details>
                    {/snippet}
                    <div class:with-sources={!hideSources && !!references?.length}>
                    {#if !hideSources && references?.length && sourcesFirst}
                        {@render sourceLinks()}
                    {/if}
                    <MessageText content={String(layer.payload?.content ?? "")} human={message.sender?.type === "human"} {language}
                        images={referenceImages(String(layer.payload?.content ?? ""), layer.payload?.references,
                            connection?.apiOrigin ?? window.location.origin)}
                        imageLimit={viewportWidth <= 600 || !maximized ? 2 : 4} />
                    {#if !hideSources && references?.length && !sourcesFirst && message.last_chunk !== false}
                        {@render sourceLinks()}
                    {/if}
                    </div>
                {:else if layer.type === "file_upload" && layer.payload?.files && allowAttachments}
                    {@const request = layer.payload as unknown as FileUploadRequest}
                    <div class="upload">
                        <span>{String(layer.payload.content ?? "Upload a file")}</span>
                        <label class="upload-button">
                            <input type="file" aria-label={widgetText(language, "upload_file")}
                                accept={Object.keys(request.files).map((extension) => `.${extension}`).join(",")}
                            multiple={(request.max_files ?? 1) > 1}
                            disabled={restoringHistory} onchange={(event) => void upload(event, request)} />
                            <span>{widgetText(language, "upload_file")}</span>
                            <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                <path d="M13.3334 4.66668V4.53334C13.3334 3.41324 13.3334 2.85319 13.1154 2.42536C12.9237 2.04904 12.6177 1.74308 12.2414 1.55133C11.8136 1.33334 11.2535 1.33334 10.1334 1.33334H5.86675C4.74664 1.33334 4.18659 1.33334 3.75877 1.55133C3.38244 1.74308 3.07648 2.04904 2.88473 2.42536C2.66675 2.85319 2.66675 3.41324 2.66675 4.53334V11.4667C2.66675 12.5868 2.66675 13.1468 2.88473 13.5747C3.07648 13.951 3.38244 14.2569 3.75877 14.4487C4.18659 14.6667 4.74664 14.6667 5.86675 14.6667H8.33341M8.33341 7.33334H5.33341M7.66675 10H5.33341M10.6667 4.66668H5.33341M12.0001 12V8.33334C12.0001 7.78106 12.4478 7.33334 13.0001 7.33334C13.5524 7.33334 14.0001 7.78106 14.0001 8.33334V12C14.0001 13.1046 13.1047 14 12.0001 14C10.8955 14 10.0001 13.1046 10.0001 12V9.33334" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                            </svg>
                        </label>
                    </div>
                {:else if (layer.type === "thumbs_rating" || layer.type === "thumbs_rating_without_details")
                    && connection && typeof message.id === "number"}
                    {@const target = [...messages.slice(0, index)].reverse().find((previous) =>
                        typeof previous.id === "number" && !previous.stack?.some((part) =>
                            ["thumbs_rating", "thumbs_rating_without_details", "star_rating", "text_feedback"].includes(part.type)))}
                    {#if target && typeof target.id === "number"}
                        <Feedback {connection} source={message.id} target={target.id} {language}
                            noDetails={layer.type === "thumbs_rating_without_details"} onFeedbackSent={notifyFeedbackSent}
                            copyText={noCopyToClipboard ? "" : String(target.stack?.find((part) => ["message", "message_chunk", "text"].includes(part.type))?.payload?.content ?? "")} />
                    {/if}
                {:else if (layer.type === "star_rating" || layer.type === "text_feedback")
                    && connection && typeof message.id === "number"}
                    {@const target = [...messages.slice(0, index)].reverse().find((previous) =>
                        typeof previous.id === "number" && !previous.stack?.some((part) =>
                            ["thumbs_rating", "thumbs_rating_without_details", "star_rating", "text_feedback"].includes(part.type)))}
                    {#if target && typeof target.id === "number"}
                        <StructuredFeedback {connection} source={message.id} target={target.id}
                            type={layer.type} data={layer.payload ?? {}} {language} />
                    {/if}
                {:else if layer.type === "file_uploaded"}
                    <Attachment data={layer.payload ?? {}} />
                {:else if layer.type === "file_download"}
                    <Attachment data={layer.payload ?? {}} />
                {:else if showToolMessages && layer.type === "tool_use"}
                    <MessageText content={`Tool ${String(layer.payload?.name ?? "")} called with args ${JSON.stringify(layer.payload?.args)}`} />
                {:else if showToolMessages && layer.type === "tool_result"}
                    <MessageText content={`Tool result for ${String(layer.payload?.name ?? "")}: ${JSON.stringify(layer.payload?.result, null, 2)}`} />
                {:else if ["gtm_tag", "close_conversation"].includes(layer.type)}
                    <!-- Broker control layers are not visible chat bubbles. -->
                {:else if !["gtm_tag", "close_conversation"].includes(layer.type)}
                    <p class="unsupported">Unsupported message type: {layer.type}</p>
                {/if}
              {/each}
            {/if}
            {#if connection && feedbackGroups.byTarget.has(index)}
              <div class="attached-feedback">
                {#each feedbackGroups.byTarget.get(index) ?? [] as attached}
                    {#if attached.type === "thumbs_rating" || attached.type === "thumbs_rating_without_details"}
                        <Feedback {connection} source={attached.source} target={attached.target} {language}
                            noDetails={attached.type === "thumbs_rating_without_details"} onFeedbackSent={notifyFeedbackSent}
                            copyText={noCopyToClipboard ? "" : String(message.stack?.find((part) => ["message", "message_chunk", "text"].includes(part.type))?.payload?.content ?? "")} />
                    {:else}
                        <StructuredFeedback {connection} source={attached.source} target={attached.target}
                            type={attached.type} data={attached.data} {language} />
                    {/if}
                {/each}
              </div>
            {/if}
            {#if enableResend && connected && message.sender?.type === "human"
                && index > 0 && typeof messages[index - 1]?.id === "number"}
                <button type="button" class="resend" onclick={() => resend(index)}>{widgetText(language, "resetconversation")}</button>
            {/if}
            </div>
            {/if}
          {/if}
        {/each}
        {#if awaitingReply && connected && !busy && !restoringHistory && !conversationClosed && !error}
            <div class="reply-indicator" role="status">
                <span class="sr-only">{widgetText(language, "waitingforreply")}</span>
                <span class="reply-dots" aria-hidden="true"></span>
            </div>
        {/if}
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <form class="chat-prompt-wrapper" onsubmit={(event) => { event.preventDefault(); send(); }}>
        <label class="sr-only" for={scope ? `${scope}-message` : undefined}>{widgetText(language, "writeaquestionhere")}</label>
        {#if allowAttachments}
            <svg class="composer-attachment" width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M3.77972 9.5539L9.52497 3.80866C11.2335 2.10012 14.0037 2.10012 15.7122 3.80866C17.4207 5.5172 17.4205 8.28745 15.712 9.996L9.08287 16.6251C7.94384 17.7642 6.09742 17.764 4.95839 16.625C3.81936 15.4859 3.81908 13.6394 4.95811 12.5004L11.5872 5.87124C12.1567 5.30173 13.0806 5.30173 13.6501 5.87124C14.2196 6.44076 14.2192 7.3639 13.6497 7.93342L7.90448 13.6787" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        {/if}
        <textarea class="chat-prompt-outer chat-prompt" id={scope ? `${scope}-message` : undefined} rows="1" bind:value={draft}
            placeholder={widgetText(language, "writeaquestionhere")}
            oninput={() => (promptIndex = -1)} onkeydown={promptKeydown}
             disabled={!connected || busy || conversationClosed || previewMode}></textarea>
        {#if speechEnabled && (!draft.trim() || transcribing)}
            <button class="send-button microphone-button" type="button"
                aria-label={widgetText(language, transcribing ? "stopdictation" : "startdictation")}
                aria-pressed={transcribing} onclick={() => speech?.toggle()}>
                {#if transcribing}
                    <span class="micro-ripple"></span><span class="micro-ripple delayed"></span>
                {/if}
                <svg width="20" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M16.6667 10V10.8333C16.6667 14.5152 13.6819 17.5 10 17.5C6.31814 17.5 3.33337 14.5152 3.33337 10.8333V10M10 14.1667C8.15909 14.1667 6.66671 12.6743 6.66671 10.8333V5.83333C6.66671 3.99238 8.15909 2.5 10 2.5C11.841 2.5 13.3334 3.99238 13.3334 5.83333V10.8333C13.3334 12.6743 11.841 14.1667 10 14.1667Z" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
            </button>
        {:else}
        <button class="send-button" type="submit" aria-label={widgetText(language, "send")}
            disabled={!connected || !draft.trim() || restoringHistory || awaitingReply || conversationClosed || previewMode}>
            <svg width="20" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M16.6667 3.33334L2.5 7.76144L8.75 11.25M16.6667 3.33334L12.0833 17.5L8.75 11.25M16.6667 3.33334L8.75 11.25" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        </button>
        {/if}
    </form>
    <p class="status" role="status">{widgetText(language, connected ? "connected" : "disconnected")}</p>
    {#if feedbackToast}<p class="feedback-toast" role="status">{widgetText(language, "feedbacksent")}</p>{/if}
    </div>
    {#if splitScreenUrl}
        {#if !iframeTakeover}<div class="split-divider" role="slider" tabindex="0" aria-label="Chat panel width"
            aria-orientation="horizontal" aria-valuemin="20" aria-valuemax="80" aria-valuenow={Math.round(splitWidth)}
            onpointerdown={startSplitResize} onkeydown={resizeSplitWithKeyboard}></div>{/if}
        <div class="split-iframe"><iframe src={splitScreenUrl} title="Split-screen content" allowfullscreen></iframe></div>
    {/if}
</section>
{/if}
{/if}
{#if !fullScreen && !fitToParent}
    <button class="open-widget" class:opened type="button" aria-label={widgetText(language, opened ? "close" : "open")}
        aria-expanded={opened} onclick={() => (opened = !opened)}>
        {#if opened}
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <path d="M21.3331 21.3336L10.6665 10.667M21.3332 10.667L10.6665 21.3337" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
        {:else}
            <svg width="26" height="25" viewBox="0 0 26 25" fill="currentColor" aria-hidden="true">
                <path d="M0.200195 3.9998C0.200195 2.23249 1.63288 0.799805 3.40019 0.799805H14.6002C16.3675 0.799805 17.8002 2.23249 17.8002 3.9998V10.3998C17.8002 12.1671 16.3675 13.5998 14.6002 13.5998H11.4002L6.60019 18.3998V13.5998H3.40019C1.63288 13.5998 0.200195 12.1671 0.200195 10.3998V3.9998Z"/>
                <path d="M21.0002 7.1998V12.7998C21.0002 15.0089 19.2093 16.7998 17.0002 16.7998H12.7257L9.89896 19.6265C10.3467 19.8648 10.8577 19.9998 11.4002 19.9998H14.6002L19.4002 24.7998V19.9998H22.6002C24.3675 19.9998 25.8002 18.5671 25.8002 16.7998V10.3998C25.8002 8.63249 24.3675 7.1998 22.6002 7.1998H21.0002Z"/>
            </svg>
        {/if}
    </button>
{/if}
</div>

<style>
    @font-face {
        font-family: "ChatFAQ Open Sans";
        src: url("./open-sans.woff2") format("woff2");
        font-weight: 100 900;
        font-display: swap;
    }

    .candidate-host { position: fixed; right: 0; bottom: 0; z-index: 1000; font: 14px/1.5 "ChatFAQ Open Sans", "Open Sans", sans-serif; }
    /* Embedded chat stays below the host page's sticky header; popup keeps z-index: 1000. */
    .candidate-host.fit-to-parent { position: relative; right: auto; bottom: auto; z-index: auto; height: 100%; }
    /* Only opted-in narrow landscape layouts replace the chat; other orientations stay interactive. */
    .landscape-notice { position: absolute; right: 16px; bottom: 100px; display: grid; align-content: center; box-sizing: border-box; width: min(400px, calc(100dvw - 32px)); min-height: 180px; padding: 24px; border-radius: 10px; background: var(--chatfaq-color-chat-background-light, #dfdaea); color: var(--chatfaq-color-chatMessageBot-text-light, #020c1c); text-align: center; }
    .landscape-notice p { margin: 8px 0 0; }
    .candidate-host.fit-to-parent .landscape-notice { position: relative; right: auto; bottom: auto; width: 100%; height: 100%; }
    /* Vue uses a fixed history rail and a separate header/chat/composer column. */
    .candidate { position: absolute; right: 16px; bottom: 100px; display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: 88px minmax(0, 1fr) 88px; width: 400px; height: 580px; overflow: hidden; border-radius: 10px; box-shadow: inset 0 0 0 1px var(--chatfaq-color-menu-border, #4d4160); background: transparent; color: var(--chatfaq-color-chatMessageBot-text-light, #020c1c); }
    .candidate.history-open { grid-template-columns: 260px minmax(0, 1fr); }
    .candidate.history-open:not(.maximized):not(.full-screen):not(.fit-to-parent) { width: 660px; }
    .candidate.maximized { width: calc(100dvw - 32px); height: 85dvh; }
    .candidate.full-screen { position: fixed; inset: 0; width: 100vw; height: 100dvh; margin: 0; border-radius: 0; }
    .candidate.fit-to-parent { position: relative; right: auto; bottom: auto; width: 100%; height: 100%; margin: 0; box-shadow: none; }
    /* Overflow on an ancestor traps position:sticky inside the chat instead of the page viewport. */
    .candidate.fit-to-parent.stick-input-prompt { overflow: visible; }
    /* Match Vue's 212px fit rail for normal containers; keep a usable chat at narrow widths instead of overflowing. */
    .candidate.fit-to-parent.history-open { grid-template-columns: minmax(0, min(212px, max(0px, calc(100% - 250px)))) minmax(0, 1fr); }
    .candidate.only-chat { grid-template-rows: 0 minmax(0, 1fr) 88px; }
    /* A display:contents wrapper has no painted box; pass consumer background/backdrop to the visible chat cell. */
    .conversation-pane { display: contents; background-color: var(--chatfaq-color-chat-background-light, #dfdaea); }
    header, .messages, .chat-prompt-wrapper { grid-column: -2 / -1; min-width: 0; }
    header { grid-row: 1; display: flex; align-items: center; gap: 16px; height: 88px; padding: 0 24px; border: 1px solid var(--chatfaq-color-menu-border, #4d4160); background: var(--chatfaq-color-menu-background, linear-gradient(135deg, #463075 0%, #220d44 100%)); color: var(--chatfaq-color-menu-text, white); }
    header .header-text { display: flex; align-items: center; gap: 16px; }
    header strong { position: relative; top: -2px; font-size: 16px; font-weight: 600; line-height: 22px; }
    header .history-toggle { flex: 0 0 40px; display: grid; place-items: center; width: 40px; height: 26px; padding: 0; border: 1px solid var(--chatfaq-color-menu-border, #4d4160); border-radius: 32px; color: inherit; background: transparent; line-height: 19px; text-align: center; cursor: pointer; }
    header .history-toggle:hover { background: var(--chatfaq-color-menuItem-background-hover, #ffffff22); }
    header .mobile-arrow { display: none; }
    header > button:not(.history-toggle) { display: grid; place-items: center; flex: 0 0 40px; width: 40px; height: 40px; margin-left: auto; padding: 0; background: transparent; color: inherit; border: 1px solid var(--chatfaq-color-menu-border, #665387); border-radius: 20px; cursor: pointer; }
    header .close-widget { display: none !important; }
    nav { grid-column: 1; grid-row: 1 / 4; z-index: 2; display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border: solid var(--chatfaq-color-menu-border, #4d4160); border-width: 1px 0 1px 1px; background: var(--chatfaq-color-menu-background, linear-gradient(135deg, #463075 0%, #220d44 100%)); color: var(--chatfaq-color-menu-text, white); letter-spacing: .5px; }
    nav button { color: inherit; background: transparent; border: 0; font: inherit; letter-spacing: inherit; text-align: left; cursor: pointer; }
    nav .new-conversation { display: flex; align-items: center; gap: 8px; height: 39px; flex: 0 0 39px; margin: 16px 8px 12px; padding: 0 8px; border-radius: 4px; background: var(--chatfaq-color-menuItem-background, #ffffff1a); font: 14px/19px "ChatFAQ Open Sans", "Open Sans", sans-serif; }
    nav .new-conversation svg { flex: 0 0 16px; }
    .history-list { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 0 8px; }
    .history-list > p { padding: 8px; }
    .history-entry { display: flex; align-items: center; height: 39px; min-width: 0; margin-bottom: 4px; padding: 0 8px; border-radius: 4px; gap: 8px; }
    .history-entry:has([aria-current="page"]) { background: #1a0438; }
    .history-entry:hover { background: var(--chatfaq-color-menuItem-background-hover, #ffffff22); }
    .history-entry label { flex: 0 0 16px; line-height: 1; }
    .history-entry input[type="checkbox"] { appearance: none; width: 14px; height: 14px; margin: 0 0 0 1px; border: 1px solid #fff; border-radius: 4px; background: transparent; cursor: pointer; }
    .history-entry input[type="checkbox"]:checked { background: white; }
    .history-entry input[type="checkbox"]:checked::after { content: "✓"; display: block; color: #34205c; font-size: 11px; line-height: 12px; text-align: center; }
    .history-entry > button:first-of-type, .rename { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .history-entry > button:first-of-type { height: 23px; padding: 1px 3px; font: 14px/19px "ChatFAQ Open Sans", "Open Sans", sans-serif; letter-spacing: normal; }
    .history-entry .rename-trigger { flex: 0 0 16px; display: none; padding: 0; }
    .history-entry:hover .rename-trigger, .history-entry:focus-within .rename-trigger { display: block; }
    .rename { display: flex; align-items: center; gap: 8px; overflow: visible; }
    .rename input { flex: 0 1 155px; min-width: 30px; width: 155px; height: 23px; padding: 0 2px; border: 1px solid var(--chatfaq-color-menuItem-border-edit, white); border-radius: 4px; color: inherit; background: transparent; font: inherit; }
    .rename button { display: grid; flex: 0 0 16px; place-items: center; padding: 0; }
    .history-footer { position: relative; display: flex; flex-direction: column; flex: 0 0 238px; padding-top: 16px; }
    nav:has(.voice-toggle) .history-footer { flex-basis: 289px; }
    .history-footer::before { content: ""; position: absolute; top: 0; left: 8px; right: 8px; border-top: 1px solid var(--chatfaq-color-menu-border, #4d4160); }
    .history-footer > button { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 45px; padding: 0 16px; font: 14px/19px "ChatFAQ Open Sans", "Open Sans", sans-serif; }
    .history-footer > button svg { flex: 0 0 16px; }
    .history-footer > button:hover { background: var(--chatfaq-color-menuItem-background-hover, #ffffff22); }
    .history-actions { display: flex; flex-direction: column-reverse; margin-top: auto; padding: 0 8px; }
    .history-footer:has(> button[aria-pressed]) .history-actions { margin-top: 3px; }
    .history-footer:not(:has(> button[aria-pressed])) .history-actions { margin-bottom: 12px; }
    .history-action-row { display: flex; align-items: center; min-height: 51px; border-radius: 4px; }
    .history-action-row > button:not(.action-control), .history-action-row .action-label { display: flex; align-items: center; flex: 1; gap: 8px; min-width: 0; padding: 12px 8px; }
    .history-action-row > button:not(.action-control) { height: 43px; }
    .history-action-row .action-control { width: 18px; padding: 0; text-align: center; font-size: 15px; }
    .history-action-row > button:hover { background: var(--chatfaq-color-menuItem-background-hover, #ffffff22); }
    .brand { display: flex; align-items: center; gap: 8px; height: 60px; margin-top: auto; padding: 0 16px; border-top: 1px solid var(--chatfaq-color-menu-border, #4d4160); font-size: 12px; line-height: 19px; letter-spacing: normal; }
    .history-footer:not(:has(> button[aria-pressed])) .brand { margin-top: 0; }
    .messages { grid-row: 2; overflow-y: auto; padding: 30px 24px 24px 25px; background-color: inherit; backdrop-filter: inherit; }
    .message-entry { margin-bottom: 16px; }
    /* Restore Vue's three-dot bot bubble without tying it to the initial widget load. */
    .reply-indicator { display: flex; align-items: center; box-sizing: border-box; width: 80px; min-height: 39px; margin: 8px 86px 20px 24px; padding: 15px; border-radius: 6px 6px 6px 0; background: var(--chatfaq-color-chatMessageBot-background-light, #cac2da); }
    .candidate.dark .reply-indicator { background: var(--chatfaq-color-chatMessageBot-background-dark, #4d4160); }
    .reply-dots { width: 50px; height: 9px; background: radial-gradient(circle closest-side, var(--chatfaq-color-loader-light, #463075) 90%, transparent) 0% 50%, radial-gradient(circle closest-side, var(--chatfaq-color-loader-light, #463075) 90%, transparent) 50% 50%, radial-gradient(circle closest-side, var(--chatfaq-color-loader-light, #463075) 90%, transparent) 100% 50%; background-size: calc(100% / 3) 100%; background-repeat: no-repeat; animation: reply-dots 1s infinite linear; }
    .candidate.dark .reply-dots { background-image: radial-gradient(circle closest-side, var(--chatfaq-color-loader-dark, white) 90%, transparent), radial-gradient(circle closest-side, var(--chatfaq-color-loader-dark, white) 90%, transparent), radial-gradient(circle closest-side, var(--chatfaq-color-loader-dark, white) 90%, transparent); }
    @keyframes reply-dots { 33% { background-size: calc(100% / 3) 0%, calc(100% / 3) 100%, calc(100% / 3) 100%; } 50% { background-size: calc(100% / 3) 100%, calc(100% / 3) 0%, calc(100% / 3) 100%; } 66% { background-size: calc(100% / 3) 100%, calc(100% / 3) 100%, calc(100% / 3) 0%; } }
    @media (prefers-reduced-motion: reduce) { .reply-dots { animation: none; } }
    /* Match Vue's iframe card and allow per-message layout flags to override it. */
    .message-entry.embedded-frame { box-sizing: border-box; padding: 9px 15px; border-radius: 6px; background: var(--chatfaq-color-chatMessageBot-background-light, #cac2da); }
    .candidate.dark .message-entry.embedded-frame { background: var(--chatfaq-color-chatMessageBot-background-dark, #4d4160); }
    .message-entry.embedded-frame.full-width { width: 100%; max-width: 100%; }
    .message-entry.embedded-frame.no-padding { padding: 0; }
    @media (max-width: 600px) {
        .message-entry.embedded-frame.mobile-no-margins { width: calc(100% - 10px); max-width: calc(100% - 10px); margin-inline: 5px; }
    }
    @media (min-width: 601px) {
        .message-entry.embedded-frame.desktop-no-margins { width: calc(100% - 10px); max-width: calc(100% - 10px); margin-inline: 5px; }
    }
    /* Vue gives non-text broker stacks their own padded card, not the browser's native controls. */
    .message-entry.rich { width: fit-content; max-width: min(570px, calc(100% - 62px)); padding: 9px 15px; border-radius: 6px; background: var(--chatfaq-color-chatMessageBot-background-light, #cac2da); line-height: 19px; }
    .message-entry.rich.attachment-entry { width: 300px; }
    .message-entry.rich.feedback-text { width: min(570px, calc(100% - 62px)); }
    .candidate.dark .message-entry.rich { background: var(--chatfaq-color-chatMessageBot-background-dark, #4d4160); color: var(--chatfaq-color-chatMessageBot-text-dark, white); }
    .with-sources { display: flex; flex-direction: column; width: fit-content; max-width: 100%; padding: 9px 15px 19px; border-radius: 6px; background: var(--chatfaq-color-chatMessageBot-background-light, #cac2da); }
    .with-sources :global(.message-text) { padding: 0; background: transparent; }
    .candidate.dark .with-sources { background: var(--chatfaq-color-chatMessageBot-background-dark, #4d4160); }
    .references { border-top: 1px solid var(--chatfaq-color-separator-light, #a397bc); margin-top: 8px; padding-top: 8px; color: var(--chatfaq-color-chatMessageReferenceTitle-text-light, #4d4160); font-style: italic; }
    .references summary { display: flex; align-items: flex-start; cursor: pointer; list-style: none; line-height: 20px; }
    .references summary::-webkit-details-marker { display: none; }
    .references .source-count { display: inline-flex; align-items: center; gap: 4px; margin-left: 8px; padding: 2px 6px; border-radius: 4px; background: var(--chatfaq-color-chatMessageReference-background-light, #4630751a); color: var(--chatfaq-color-chatMessageReference-text-light, #463075); font: normal 12px/16px "ChatFAQ Open Sans", "Open Sans", sans-serif; white-space: nowrap; }
    .references[open] .source-count svg { transform: rotate(180deg); }
    .references a { display: block; width: fit-content; margin: 8px 8px 0 0; padding: 2px 6px; border-radius: 4px; background: var(--chatfaq-color-chatMessageReference-background-light, #4630751a); color: var(--chatfaq-color-chatMessageReference-text-light, #463075); text-decoration: none; font-style: normal; }
    /* Vue reserves 86px opposite a bot bubble (24px on its own side). */
    .message-entry:not(.human) { max-width: calc(100% - 62px); }
    .message-entry.human { margin-left: 62px; }
    .message-entry.human.uploaded-entry { width: 257px; max-width: calc(100% - 62px); margin-left: auto; padding: 9px 15px; }
    .message-entry.human.uploaded-entry :global(.attachment-file) { width: 225px; max-width: 100%; gap: 14px; }
    .chat-prompt-wrapper { position: relative; grid-row: 3; display: flex; align-items: center; gap: 8px; margin-inline: 1px; padding: 24px; background-color: var(--chatfaq-color-chat-background-light, #dfdaea); }
    .candidate.full-screen .chat-prompt-wrapper { transform: translateY(-1px); }
    .chat-prompt { flex: 1; min-width: 0; box-sizing: border-box; height: 40px; max-height: 190px; padding: 9px 16px; border: 1px solid var(--chatfaq-color-chatInput-border-light, #9c99a4); border-radius: 4px; box-shadow: 0 4px 4px var(--chatfaq-box-shadows-color, #00000018); color: inherit; background: transparent; resize: none; font: 600 14px/19px "ChatFAQ Open Sans", "Open Sans", sans-serif; }
    .chat-prompt:focus { outline: 0; }
    .chat-prompt:focus-visible { border-bottom: 2px solid var(--chatfaq-color-chatMessageHuman-background-light, #139b16); }
    .chat-prompt::placeholder { font-style: italic; color: var(--chatfaq-color-chatPlaceholder-text-light, rgba(2, 12, 28, .6)); }
    /* ActiveSeed targets Vue's contenteditable ::before; match that host override on our textarea. */
    :global(.chatfaq-assistant-wrapper) .candidate:not(.dark) .chat-prompt::placeholder { color: #7a6354; font-weight: 400; }
    .composer-attachment { position: absolute; z-index: 1; left: 40px; color: var(--chatfaq-color-chatPlaceholder-text-light, #9a8eb5); pointer-events: none; }
    .chat-prompt-wrapper:has(.composer-attachment) .chat-prompt { padding-left: 52px; }
    .send-button { flex: 0 0 40px; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 4px; background: var(--chatfaq-prompt-button-background-color-light, #463075); color: var(--chatfaq-send-icon-color-light, white); font: inherit; cursor: pointer; }
    .send-button svg { display: inline-block; vertical-align: middle; }
    .microphone-button { position: relative; display: flex; align-items: center; justify-content: center; }
    .microphone-button svg { position: relative; z-index: 1; }
    .micro-ripple { position: absolute; inset: 0; border-radius: 4px; background: inherit; animation: micro-pulse 1.7s infinite; pointer-events: none; }
    .micro-ripple.delayed { animation-delay: .5s; }
    @keyframes micro-pulse { from { transform: scale(1); opacity: .7; } to { transform: scale(1.5); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .micro-ripple { animation: none; opacity: 0; } }
    .send-button:disabled { cursor: default; }
    .send-button:disabled svg { opacity: .6; }
    .sr-only, .status { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    .open-widget { display: grid; place-items: center; margin: 24px 24px 24px auto; width: 60px; height: 60px; padding: 0; border: 0; border-radius: 50%; background: var(--chatfaq-color-bubbleButton-background, #463075); color: var(--chatfaq-bubble-button-open-icon-color, white); cursor: pointer; }
    .open-widget:hover { background: var(--chatfaq-color-bubbleButton-background-hover, #554189); }
    .candidate.dark { color: var(--chatfaq-color-chatMessageBot-text-dark, white); }
    .candidate.dark .conversation-pane { background-color: var(--chatfaq-color-chat-background-dark, #242424); }
    .candidate.dark .chat-prompt-wrapper { background-color: var(--chatfaq-color-chat-background-dark, #242424); }
    .candidate.dark .chat-prompt::placeholder { color: var(--chatfaq-color-chatInput-text-dark, white); }
    .candidate.dark .chat-prompt:focus-visible { border-bottom-color: var(--chatfaq-color-chatMessageHuman-background-dark, #34205c); }
    .upload { display: flex; flex-direction: column; }
    .upload-button { position: relative; display: flex; align-self: flex-start; align-items: center; gap: 8px; margin: 8px 0 7px; padding: 8px 10px; border: 1px solid rgba(0,25,120,.1); border-radius: 4px; background: var(--chatfaq-color-chatMessageReference-background-light, #4630751a); color: var(--chatfaq-message-file-attachment-text-color-light, #463075); cursor: pointer; font: 600 12px/18px "ChatFAQ Open Sans", "Open Sans", sans-serif; }
    .upload-button:focus-within { outline: 2px solid currentColor; }
    .upload-button input { position: absolute; width: 1px; height: 1px; opacity: 0; }
    .upload-button svg { color: var(--chatfaq-message-file-attachment-icon-color-light, #463075); }
    .candidate.dark .upload-button { background: var(--chatfaq-color-chatMessageReference-background-dark, #34205c); color: var(--chatfaq-message-file-attachment-text-color-dark, white); }
    .attached-feedback { display: flex; flex-wrap: wrap; gap: .5rem; margin: 0; }
    .message-entry.has-attached-feedback .attached-feedback { width: min(300px, 100%); }
    :global(.candidate .message-entry.has-attached-feedback:has(.feedback label)) { width: 312px; max-width: calc(100% - 62px); }
    :global(.candidate .message-entry.has-attached-feedback:has(.feedback label) .with-sources),
    :global(.candidate .message-entry.has-attached-feedback:has(.feedback label) .attached-feedback) { width: 100%; }
    :global(.candidate .message-entry.has-attached-feedback:has(.feedback label) .with-sources) { padding-bottom: 20px; }
    .messages .unsupported { border: 1px dashed #ba841b; background: #fff9eb; }
    .error { position: absolute; bottom: 88px; right: 0; z-index: 1; padding: .5rem 1rem; color: #a12020; background: white; }
    .feedback-toast { position: absolute; bottom: 90px; right: 24px; z-index: 2; padding: 8px 14px; border-radius: 6px; background: var(--chatfaq-color-chatMessageBot-background-light, #cac2da); }
    .candidate.stick-input-prompt .chat-prompt-wrapper { position: sticky; bottom: 0; z-index: 1; }
    /* Divide only the space remaining after the history rail and drag handle. */
    .candidate.split-screen { grid-template-columns: minmax(0, calc((100% - 8px) * var(--split-ratio))) 8px minmax(0, 1fr); }
    .candidate.split-screen.history-open { grid-template-columns: 260px minmax(0, calc((100% - 268px) * var(--split-ratio))) 8px minmax(0, 1fr); }
    .candidate.split-screen header { grid-column: 1 / -1; }
    .candidate.split-screen.history-open header { grid-column: 2 / -1; }
    .candidate.split-screen .messages, .candidate.split-screen .chat-prompt-wrapper { grid-column: 1; }
    .candidate.split-screen .messages { margin-left: 1px; padding-left: 24px; }
    .candidate.split-screen.history-open .messages, .candidate.split-screen.history-open .chat-prompt-wrapper { grid-column: 2; }
    .split-divider { grid-column: -3; grid-row: 2 / 4; padding: 0; border: 0; background: #e4e4e4; cursor: col-resize; touch-action: none; }
    .split-iframe { grid-column: -2; grid-row: 2 / 4; min-width: 0; }
    .split-iframe iframe { display: block; width: 100%; height: 100%; border: 0; }
    @media (max-width: 600px) {
        .candidate, .candidate.maximized { position: fixed; inset: 0; width: 100vw; height: 100dvh; margin: 0; border-radius: 0; }
        .candidate.fit-to-parent { position: relative; width: 100%; height: 100%; }
        .open-widget.opened { display: none; }
        .candidate.history-open { grid-template-columns: minmax(0, 1fr); }
        .candidate.fit-to-parent.history-open { grid-template-columns: minmax(0, 1fr); }
        .candidate.split-screen.history-open { grid-template-columns: minmax(0, calc((100% - 8px) * var(--split-ratio))) 8px minmax(0, 1fr); }
        .candidate.split-screen.history-open header { grid-column: 1 / -1; }
        .candidate.split-screen.history-open .messages, .candidate.split-screen.history-open .chat-prompt-wrapper { grid-column: 1; }
        .candidate.history-open::after { content: ""; position: absolute; inset: 0; z-index: 1; background: #020c1cba; pointer-events: none; }
        nav { position: absolute; top: 0; left: 0; bottom: 0; width: 260px; }
        header { padding-left: 24px; }
        .candidate.history-open header .history-toggle { position: absolute; top: 31px; left: 281px; z-index: 3; height: 40px; background: #463075; border: 0; }
        .candidate.history-open header .desktop-arrow { display: none; }
        .candidate.history-open header .mobile-arrow { display: block; }
        .candidate.history-open header .header-text { visibility: hidden; }
        header .size-toggle { display: none !important; }
        header .close-widget { display: grid !important; }
    }
    /* A broker takeover temporarily gives the iframe the whole widget, even with history open. */
    .candidate.split-screen.iframe-takeover { grid-template-columns: minmax(0, 1fr); }
    .candidate.split-screen.iframe-takeover .conversation-pane,
    .candidate.split-screen.iframe-takeover nav,
    .candidate.split-screen.iframe-takeover.history-open::after { display: none; }
    .candidate.split-screen.iframe-takeover .split-iframe { grid-column: 1 / -1; grid-row: 1 / -1; }
</style>
