/** Headless broker transport shared by the canonical Svelte widget. */
export interface WidgetMessage {
    stack_id: string;
    stack: Array<{ type: string; payload?: Record<string, unknown> }>;
    sender: { type: string; platform?: string; id?: string };
    [key: string]: unknown;
}

export interface ChatConnection {
    wsOrigin: string;
    apiOrigin: string;
    fsmDef: string;
    userId: string;
    conversationId: string;
    metadata?: Record<string, unknown>;
    token?: string;
    stateOverride?: string;
}

export interface Conversation {
    id: string | number;
    platform_conversation_id: string | number;
    name?: string;
}

export interface UserFeedback {
    id: number;
    message_source: number;
    message_target: number;
    feedback_data: {
        thumb_value?: "positive" | "negative";
        feedback_comment?: string;
        feedback_comment_selection?: string[];
        star_rating?: number;
        star_rating_max?: number;
    };
}

export interface FileUploadRequest {
    max_files?: number;
    files: Record<string, {
        max_size: number;
        presigned_urls?: string[];
        s3_paths?: string[];
        content_type?: string;
    }>;
}

/** Match the Vue widget's ten-year browser identity across both implementations. */
export function getWidgetUserId(): string {
    const cookie = document.cookie.match(/(?:^|;\s*)chatfaq-user-uuid=([^;]+)/);
    if (cookie?.[1]) return decodeURIComponent(cookie[1]);
    const id = crypto.randomUUID();
    const expires = new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000).toUTCString();
    document.cookie = `chatfaq-user-uuid=${id}; expires=${expires}; path=/; SameSite=Lax`;
    return id;
}

/** Keep authenticated fetches on the same origin as the Vue widget. */
function headers(connection: ChatConnection, extra: Record<string, string> = {}): Headers {
    const result = new Headers(extra);
    if (connection.token) result.set("Authorization", `Token ${connection.token}`);
    return result;
}

function notifyUnauthorized(response: Response): void {
    if (response.status === 401 || response.status === 403) {
        document.dispatchEvent(new Event("chatfaq-logout"));
    }
}

/** Load the same backend configuration rather than inventing UI defaults. */
export async function loadWidgetConfig(apiOrigin: string, id: string, token?: string): Promise<Record<string, unknown>> {
    const response = await fetch(`${apiOrigin}/back/api/widget/widgets/${encodeURIComponent(id)}/`, {
        headers: headers(
            { apiOrigin, wsOrigin: "", fsmDef: "", userId: "", conversationId: "", token },
            { "widget-id": id },
        ),
    });
    notifyUnauthorized(response);
    if (!response.ok) throw new Error(`Widget configuration unavailable (${response.status})`);
    return response.json();
}

/** Backend history is keyed by sender, not by the WebSocket conversation ID. */
export async function loadConversations(connection: ChatConnection): Promise<Conversation[]> {
    const url = new URL("/back/api/broker/conversations/from_sender/", connection.apiOrigin);
    url.searchParams.set("sender", connection.userId);
    const response = await fetch(url, { headers: headers(connection) });
    notifyUnauthorized(response);
    if (!response.ok) throw new Error(`Conversation history unavailable (${response.status})`);
    return response.json();
}

/** Read the broker's stored message chain by database ID when reopening a conversation. */
export async function loadMessages(connection: ChatConnection, conversation: Conversation): Promise<WidgetMessage[]> {
    const response = await fetch(
        `${connection.apiOrigin}/back/api/broker/conversations/${encodeURIComponent(conversation.id)}/`,
        { headers: headers(connection) },
    );
    notifyUnauthorized(response);
    if (!response.ok) throw new Error(`Conversation unavailable (${response.status})`);
    const body = await response.json();
    return body.msgs_chain ?? [];
}

/** Send Cawl's conversation-level tags separately from per-message feedback. */
export async function saveConversationFeedback(
    connection: ChatConnection, conversationId: string, tags: string[], comment: string,
): Promise<void> {
    const response = await fetch(`${connection.apiOrigin}/back/api/broker/conversation-feedback/`, {
        method: "POST",
        headers: headers(connection, { "Content-Type": "application/json" }),
        body: JSON.stringify({ conversation_id: conversationId, tags, comment }),
    });
    notifyUnauthorized(response);
    if (!response.ok) throw new Error(`Conversation feedback unavailable (${response.status})`);
}

/** History mutations use database IDs, never the public socket conversation IDs. */
export async function renameConversation(connection: ChatConnection, id: Conversation["id"], name: string): Promise<void> {
    const response = await fetch(
        `${connection.apiOrigin}/back/api/broker/conversations/${encodeURIComponent(id)}/`,
        {
            method: "PATCH",
            headers: headers(connection, { "Content-Type": "application/json" }),
            body: JSON.stringify({ name }),
        },
    );
    notifyUnauthorized(response);
    if (!response.ok) throw new Error(`Conversation not renamed (${response.status})`);
}

/** Use the broker's per-conversation endpoint and stop on the first rejected deletion. */
export async function deleteConversations(connection: ChatConnection, ids: Array<Conversation["id"]>): Promise<void> {
    for (const id of ids) {
        const response = await fetch(
            `${connection.apiOrigin}/back/api/broker/conversations/${encodeURIComponent(id)}/`,
            { method: "DELETE", headers: headers(connection) },
        );
        notifyUnauthorized(response);
        if (!response.ok) throw new Error(`Conversation not deleted (${response.status})`);
    }
}

/** Return the server's text/ZIP export without leaking an object URL across embeds. */
export async function downloadConversations(
    connection: ChatConnection, ids: Array<Conversation["id"]>,
): Promise<{ blob: Blob; filename: string }> {
    if (!ids.length) throw new Error("No conversations to download");
    const response = await fetch(
        `${connection.apiOrigin}/back/api/broker/conversations/${ids.map((id) => encodeURIComponent(id)).join(",")}/download/`,
        { method: "POST", headers: headers(connection, { "Content-Type": "application/json" }) },
    );
    notifyUnauthorized(response);
    if (!response.ok) throw new Error(`Conversation download unavailable (${response.status})`);
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1]?.split(/[\\/]/).pop()
        || (ids.length === 1 ? "conversation.txt" : "conversations.zip");
    return { blob: await response.blob(), filename };
}

/** Match the Vue feedback API's source/target pair and two-phase POST/PATCH. */
export async function loadFeedback(connection: ChatConnection, messageId: number): Promise<UserFeedback | null> {
    const url = new URL("/back/api/broker/user-feedback/", connection.apiOrigin);
    url.searchParams.set("message_source", String(messageId));
    const response = await fetch(url, { headers: headers(connection) });
    notifyUnauthorized(response);
    if (!response.ok) throw new Error(`Feedback unavailable (${response.status})`);
    const body = await response.json();
    return body.results?.[0] ?? null;
}

/** Preserve the original thumb/reason payload while sharing persistence with other feedback types. */
export async function saveFeedback(
    connection: ChatConnection,
    source: number,
    target: number,
    value: "positive" | "negative",
    comment = "",
    reasons: string[] = [],
    existingId?: number,
): Promise<UserFeedback> {
    return saveFeedbackData(connection, source, target, {
        thumb_value: value,
        ...(comment.trim() ? { feedback_comment: comment.trim() } : {}),
        feedback_comment_selection: reasons,
    }, existingId);
}

/** Share one endpoint for thumbs, stars and free-text feedback. */
export async function saveFeedbackData(
    connection: ChatConnection,
    source: number,
    target: number,
    data: UserFeedback["feedback_data"],
    existingId?: number,
): Promise<UserFeedback> {
    const url = `${connection.apiOrigin}/back/api/broker/user-feedback/${existingId ? `${existingId}/` : ""}`;
    const response = await fetch(url, {
        method: existingId ? "PATCH" : "POST",
        headers: headers(connection, { "Content-Type": "application/json" }),
        body: JSON.stringify({
            message_source: source,
            message_target: target,
            feedback_data: data,
            ...(existingId ? { id: existingId } : {}),
        }),
    });
    notifyUnauthorized(response);
    if (!response.ok) throw new Error(`Feedback not saved (${response.status})`);
    return response.json();
}

/** Own exactly one socket and timer so navigation cannot keep an old chat alive. */
export class ChatTransport {
    private socket?: WebSocket;
    private retry?: ReturnType<typeof setTimeout>;
    private generation = 0;
    private disposed = false;
    private uploads = new Set<AbortController>();

    constructor(
        private connection: ChatConnection,
        private onMessage: (message: WidgetMessage) => void,
        private onStatus: (connected: boolean) => void,
        private onError: (message: string) => void,
    ) {}

    connect(): void {
        if (this.disposed) return;
        clearTimeout(this.retry);
        this.closeSocket();
        const generation = ++this.generation;
        const params = new URLSearchParams({ metadata: JSON.stringify(this.connection.metadata ?? {}) });
        if (this.connection.token) params.set("token", this.connection.token);
        if (this.connection.stateOverride) params.set("state_override", this.connection.stateOverride);
        const path = [
            "back/ws/broker",
            encodeURIComponent(this.connection.conversationId),
            encodeURIComponent(this.connection.fsmDef),
            encodeURIComponent(this.connection.userId),
        ].join("/");
        const socket = new WebSocket(`${this.connection.wsOrigin.replace(/\/$/, "")}/${path}/?${params}`);
        this.socket = socket;
        this.onStatus(false);
        socket.onopen = () => {
            if (generation === this.generation && !this.disposed) this.onStatus(true);
        };
        socket.onmessage = (event) => {
            if (generation !== this.generation || this.disposed) return;
            try {
                const message = JSON.parse(event.data);
                if (message.status === 400) this.onError(String(message.payload ?? "Chat error"));
                else this.onMessage(message);
            } catch {
                this.onError("Invalid chat response");
            }
        };
        socket.onclose = (event) => {
            if (generation !== this.generation || this.disposed) return;
            this.onStatus(false);
            if (event.code === 3000 || event.code === 4000) {
                this.onError(event.reason || "Chat service unavailable");
                return;
            }
            this.retry = setTimeout(() => this.connect(), 1000);
        };
    }

    /** Use the broker's stack envelope for both text and uploaded files. */
    sendStack(stack: WidgetMessage["stack"]): WidgetMessage {
        if (this.socket?.readyState !== WebSocket.OPEN) throw new Error("Chat is not connected");
        const message: WidgetMessage = {
            sender: { type: "human", platform: "WS", id: this.connection.userId },
            stack,
            stack_id: crypto.randomUUID(),
            stack_group_id: crypto.randomUUID(),
            last: true,
        };
        this.socket.send(JSON.stringify(message));
        return message;
    }

    sendText(content: string): WidgetMessage {
        if (!content.trim()) throw new Error("Cannot send an empty message");
        return this.sendStack([{ type: "message", payload: { content } }]);
    }

    /** Validate every file before using the one-time upload URLs from the FSM. */
    async sendFiles(files: File[], request: FileUploadRequest): Promise<WidgetMessage> {
        if (this.disposed || this.socket?.readyState !== WebSocket.OPEN) {
            throw new Error("Chat is not connected");
        }
        const generation = this.generation;
        if (!files.length || files.length > (request.max_files || 1)) throw new Error("Too many files");
        for (const file of files) {
            const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
            const rule = request.files[extension];
            if (!rule) throw new Error(`File type not allowed: ${file.name}`);
            if (file.size > rule.max_size) throw new Error(`File too large: ${file.name}`);
            if (!rule.presigned_urls?.length || !rule.s3_paths?.length) {
                throw new Error(`No upload URL available: ${file.name}`);
            }
        }
        const uploaded: Array<{ name: string; s3_path: string }> = [];
        for (const [index, file] of files.entries()) {
            const extension = file.name.split(".").pop()!.toLowerCase();
            const rule = request.files[extension];
            const url = rule.presigned_urls?.[index];
            const path = rule.s3_paths?.[index];
            if (!url || !path) throw new Error(`No upload URL available: ${file.name}`);
            const controller = new AbortController();
            this.uploads.add(controller);
            try {
                const response = await fetch(url, {
                    method: "PUT",
                    headers: { "Content-Type": rule.content_type || file.type },
                    body: file,
                    signal: controller.signal,
                });
                if (!response.ok) throw new Error(`Upload failed: ${file.name}`);
                if (this.disposed || generation !== this.generation) throw new Error("Chat has changed");
                uploaded.push({ name: file.name, s3_path: path });
            } finally {
                this.uploads.delete(controller);
            }
        }
        if (generation !== this.generation) throw new Error("Chat has changed");
        return this.sendStack([{ type: "file_uploaded", payload: { files: uploaded } }]);
    }

    reset(messageId: string): void {
        if (this.socket?.readyState !== WebSocket.OPEN) throw new Error("Chat is not connected");
        this.socket.send(JSON.stringify({ reset: messageId }));
    }

    /** Switching conversations closes the old socket without scheduling a reconnect. */
    switchConversation(id: string): void {
        this.abortUploads();
        this.connection = { ...this.connection, conversationId: id };
        this.connect();
    }

    private abortUploads(): void {
        for (const controller of this.uploads) controller.abort();
        this.uploads.clear();
    }

    private closeSocket(): void {
        if (!this.socket) return;
        this.socket.onclose = null;
        this.socket.onopen = null;
        this.socket.onmessage = null;
        this.socket.close();
        this.socket = undefined;
    }

    dispose(): void {
        this.disposed = true;
        ++this.generation;
        clearTimeout(this.retry);
        this.abortUploads();
        this.closeSocket();
    }
}
