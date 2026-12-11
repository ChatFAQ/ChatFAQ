export interface SpeechResult {
    isFinal: boolean;
    0: { transcript: string };
}

export interface SpeechEvent {
    results: ArrayLike<SpeechResult>;
}

export interface Recognition {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    maxAlternatives: number;
    onstart: (() => void) | null;
    onend: (() => void) | null;
    onresult: ((event: SpeechEvent) => void) | null;
    onerror: ((event: { error: string }) => void) | null;
    start(): void;
    stop(): void;
    abort(): void;
}

export type RecognitionConstructor = new () => Recognition;

export interface SpeechOptions {
    lang: string;
    interim: boolean;
    autoSend: boolean;
    alwaysOn: boolean;
    phrase?: string;
}

/** Match Vue's two recognizers without leaving a background microphone on unmount. */
export class SpeechInput {
    private transcription: Recognition;
    private activation?: Recognition;
    private disposed = false;
    private denied = false;
    private listening = false;
    private phraseListening = false;
    private phraseMatched = false;
    private hasText = false;

    constructor(
        factory: RecognitionConstructor,
        private options: SpeechOptions,
        private onText: (text: string) => void,
        private onSend: () => void,
        private onListening: (active: boolean) => void,
        private onError: (message: string) => void,
    ) {
        this.transcription = this.create(factory);
        this.transcription.onstart = () => {
            if (!this.disposed) {
                this.listening = true;
                this.hasText = false;
                this.onListening(true);
            }
        };
        this.transcription.onresult = (event) => {
            if (this.disposed) return;
            const text = this.transcript(event);
            if (text) {
                this.hasText = true;
                this.onText(text);
            }
        };
        this.transcription.onend = () => {
            if (this.disposed) return;
            this.listening = false;
            this.onListening(false);
            if (this.options.autoSend && this.hasText && !this.denied) this.onSend();
            this.hasText = false;
            if (this.options.phrase && !this.denied) this.startActivation();
            else if (this.options.alwaysOn && !this.denied) this.start();
        };
        this.transcription.onerror = (event) => this.handleError(event.error);

        if (options.phrase && !options.alwaysOn) {
            this.activation = this.create(factory);
            this.activation.onstart = () => { this.phraseListening = true; };
            this.activation.onresult = (event) => {
                if (this.disposed || !this.options.phrase) return;
                if (this.transcript(event).toLowerCase().includes(this.options.phrase.toLowerCase())) {
                    this.phraseMatched = true;
                    this.activation?.stop();
                }
            };
            this.activation.onend = () => {
                if (this.disposed) return;
                this.phraseListening = false;
                if (this.phraseMatched) {
                    this.phraseMatched = false;
                    this.start();
                } else if (!this.denied) this.startActivation();
            };
            this.activation.onerror = (event) => this.handleError(event.error);
        }
        if (options.alwaysOn) this.start();
        else if (options.phrase) this.startActivation();
    }

    private create(factory: RecognitionConstructor): Recognition {
        const recognition = new factory();
        recognition.lang = this.options.lang || "en-US";
        recognition.continuous = false;
        recognition.interimResults = this.options.interim;
        recognition.maxAlternatives = 1;
        return recognition;
    }

    private transcript(event: SpeechEvent): string {
        let final = "";
        let interim = "";
        for (let index = 0; index < event.results.length; index++) {
            const item = event.results[index];
            if (item.isFinal) final += item[0]?.transcript ?? "";
            else interim += item[0]?.transcript ?? "";
        }
        return final || interim;
    }

    private startActivation() {
        if (!this.activation || this.phraseListening || this.disposed || this.denied) return;
        this.phraseListening = true;
        this.activation.start();
    }

    private handleError(error: string) {
        if (this.disposed) return;
        if (error === "not-allowed" || error === "service-not-allowed") {
            this.denied = true;
            this.onError("Microphone access denied");
            this.activation?.abort();
            this.transcription.abort();
        } else if (error !== "no-speech" && error !== "aborted") {
            this.onError(`Speech recognition failed: ${error}`);
        }
    }

    /** A manual click bypasses phrase wake-up, while a second click stops dictation. */
    toggle() {
        if (this.disposed || this.denied) return;
        if (this.listening) this.transcription.stop();
        else if (this.phraseListening) {
            this.phraseMatched = true;
            this.activation?.stop();
        } else this.start();
    }

    start() {
        if (this.listening || this.disposed || this.denied) return;
        this.listening = true;
        this.transcription.start();
    }

    dispose() {
        this.disposed = true;
        for (const recognition of [this.transcription, this.activation]) {
            if (!recognition) continue;
            recognition.onstart = null;
            recognition.onend = null;
            recognition.onresult = null;
            recognition.onerror = null;
            recognition.abort();
        }
        this.onListening(false);
    }
}

export interface SpeechVoice {
    voiceURI: string;
}

export interface Utterance {
    pitch: number;
    rate: number;
    voice: SpeechVoice | null;
}

export interface Synthesis {
    getVoices(): SpeechVoice[];
    speak(utterance: Utterance): void;
    cancel(): void;
}

export type UtteranceConstructor = new (text: string) => Utterance;

/** Queue only unseen bot text; stream updates must not repeat already-spoken sentences. */
export class SpeechOutput {
    private received = new Map<string, string>();
    private buffer = new Map<string, string>();
    private disposed = false;
    private enabled: boolean;

    constructor(
        private synthesis: Synthesis,
        private createUtterance: UtteranceConstructor,
        private options: { enabled: boolean; pitch: number; rate: number; voices: string },
    ) {
        this.enabled = options.enabled;
    }

    push(id: string, text: string, finished: boolean): void {
        if (this.disposed || !this.enabled) return;
        const previous = this.received.get(id) ?? "";
        // A broker can replace a stack during streaming or reset it entirely.
        if (!text.startsWith(previous)) {
            this.buffer.delete(id);
            this.received.set(id, "");
        }
        const delta = text.slice((this.received.get(id) ?? "").length);
        this.received.set(id, text);
        let pending = (this.buffer.get(id) ?? "") + delta;
        const sentences = pending.match(/[^.!?]+[.!?]+(?:\s+|$)/g) ?? [];
        for (const sentence of sentences) this.speak(sentence.trim());
        pending = pending.slice(sentences.join("").length);
        if (finished && pending.trim()) {
            this.speak(pending.trim());
            pending = "";
        }
        this.buffer.set(id, pending);
    }

    private speak(text: string) {
        const utterance = new this.createUtterance(text);
        utterance.pitch = this.options.pitch;
        utterance.rate = this.options.rate;
        const preferred = this.options.voices.split(",").map((voice) => voice.trim()).filter(Boolean);
        utterance.voice = this.synthesis.getVoices().find((voice) => preferred.includes(voice.voiceURI)) ?? null;
        this.synthesis.speak(utterance);
    }

    setEnabled(enabled: boolean) {
        if (this.enabled === enabled) return;
        this.enabled = enabled;
        this.reset();
    }

    /** A new chat or microphone input must not keep reading the old reply. */
    reset() {
        this.synthesis.cancel();
        this.received.clear();
        this.buffer.clear();
    }

    dispose() {
        this.disposed = true;
        this.reset();
    }
}
