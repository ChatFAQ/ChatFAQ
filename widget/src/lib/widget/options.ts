/** Resolve the Vue widget's public data-* contract against backend settings. */
export const optionNames = [
    "chatfaqWs", "chatfaqApi", "fsmDef", "userId", "title", "subtitle",
    "startSmallMode", "fullScreen", "startWithHistoryClosed", "conversationId",
    "widgetConfigId", "hideSources", "showToolMessages", "sourcesFirst", "onlyChat",
    "fitToParent", "lang", "previewMode", "customCss", "initialConversationMetadata",
    "stateOverride", "customIFramedMsgs", "splitScreenIframe", "stickInputPrompt",
    "speechRecognition", "speechRecognitionLang", "speechRecognitionAutoSend",
    "speechRecognitionAlwaysOn", "speechRecognitionBeep", "speechRecognitionPhraseActivation",
    "speechRecognitionInterimResults", "allowAttachments", "authToken",
    "disableDayNightMode", "enableLogout", "enableResend", "speechSynthesis",
    "speechSynthesisPitch", "speechSynthesisRate", "speechSynthesisVoices",
    "speechSynthesisEnabledByDefault", "notRenderableStackTypes",
    "noMaximize", "noMenu", "noFeedbackToast", "noCopyToClipboard",
    "showIframeFullScreen", "showIframeFullScreenDelaySeconds", "enableConversationFeedback",
    "blockMobileLandscape",
] as const;

const booleans = new Set<string>([
    "startSmallMode", "fullScreen", "startWithHistoryClosed", "hideSources",
    "showToolMessages", "sourcesFirst", "onlyChat", "fitToParent", "previewMode",
    "stickInputPrompt", "speechRecognition", "speechRecognitionAutoSend",
    "speechRecognitionAlwaysOn", "speechRecognitionBeep", "speechRecognitionInterimResults",
    "allowAttachments", "disableDayNightMode", "enableLogout", "enableResend",
    "speechSynthesis", "speechSynthesisEnabledByDefault",
    "noMaximize", "noMenu", "noFeedbackToast", "noCopyToClipboard",
    "showIframeFullScreen", "enableConversationFeedback", "blockMobileLandscape",
]);
const jsonObjects = new Set(["initialConversationMetadata", "customIFramedMsgs"]);
const jsonArrays = new Set(["notRenderableStackTypes"]);

export type WidgetOptions = Record<string, unknown>;

/** Decode legacy JSONField strings before merging backend and embed settings. */
function jsonOption(key: string, raw: unknown): Record<string, unknown> | unknown[] {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (jsonArrays.has(key)) {
        if (!Array.isArray(value)) throw new Error(`${key} must be an array`);
    } else if (!value || Array.isArray(value) || typeof value !== "object") {
        throw new Error(`${key} must be an object`);
    }
    return value as Record<string, unknown> | unknown[];
}

/** Normalize backend and embed settings using the original widget's
 * precedence, so false-like host flags do not erase server defaults and JSON
 * objects preserve backend keys absent from the host.
 */
export function resolveWidgetOptions(
    backend: Record<string, unknown>,
    attributes: Record<string, unknown>,
): WidgetOptions {
    const options: WidgetOptions = {};
    for (const [key, value] of Object.entries(backend)) {
        const name = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
        options[name] = typeof value === "string" && (jsonObjects.has(name) || jsonArrays.has(name))
            ? jsonOption(name, value) : value;
    }
    for (const [key, raw] of Object.entries(attributes)) {
        if (raw === undefined) continue;
        if (booleans.has(key)) {
            const value = raw === true || raw === "" || raw === "true";
            options[key] = value || options[key] || false;
        } else if (jsonObjects.has(key) || jsonArrays.has(key)) {
            const value = jsonOption(key, raw);
            options[key] = jsonObjects.has(key) && typeof options[key] === "object"
                && options[key] !== null && !Array.isArray(options[key])
                ? { ...value, ...options[key] as object }
                : jsonArrays.has(key) && Array.isArray(options[key]) ? options[key] : value;
        } else if (key === "stateOverride" && typeof raw === "string" && raw) {
            // Vue parses this JSON-valued attribute before passing it to the broker.
            const value = JSON.parse(raw);
            options[key] = value || options[key];
        } else if (key === "speechSynthesisPitch" || key === "speechSynthesisRate") {
            options[key] = Number(raw) || options[key];
        } else {
            options[key] = raw || options[key];
        }
    }
    return options;
}
