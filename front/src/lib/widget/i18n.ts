import en from "../../../../widget/locales/en.json";
import es from "../../../../widget/locales/es.json";
import fr from "../../../../widget/locales/fr.json";

export type WidgetLanguage = "en" | "es" | "fr";
type WidgetKey = keyof typeof en;
const catalogs: Record<WidgetLanguage, Record<WidgetKey, string>> = { en, es, fr };
const supplemental = {
    en: {
        send: "Send", connected: "Connected", disconnected: "Disconnected",
        viewmore: "View more", minimize: "Minimize", maximize: "Maximize",
        close: "Close", open: "Open", cancel: "Cancel", save: "Save",
        rename: "Rename", conversationname: "Conversation name",
        conversationhistory: "Conversation history", chatmessages: "Chat messages",
        noprevious: "No previous conversations", readreplies: "Read replies aloud",
        startdictation: "Start dictation", stopdictation: "Stop dictation",
        resetconversation: "Reset conversation here", loading: "Loading widget…",
        messagefeedback: "Message feedback", positivefeedback: "Positive feedback",
        negativefeedback: "Negative feedback", ratethisanswer: "Rate this answer",
        writtenfeedback: "Written feedback",
    },
    es: {
        send: "Enviar", connected: "Conectado", disconnected: "Desconectado",
        viewmore: "Ver más", minimize: "Minimizar", maximize: "Maximizar",
        close: "Cerrar", open: "Abrir", cancel: "Cancelar", save: "Guardar",
        rename: "Renombrar", conversationname: "Nombre de la conversación",
        conversationhistory: "Historial de conversaciones", chatmessages: "Mensajes del chat",
        noprevious: "No hay conversaciones anteriores", readreplies: "Leer respuestas en voz alta",
        startdictation: "Iniciar dictado", stopdictation: "Detener dictado",
        resetconversation: "Reiniciar la conversación aquí", loading: "Cargando widget…",
        messagefeedback: "Valoración del mensaje", positivefeedback: "Valoración positiva",
        negativefeedback: "Valoración negativa", ratethisanswer: "Valora esta respuesta",
        writtenfeedback: "Comentario escrito",
    },
    fr: {
        send: "Envoyer", connected: "Connecté", disconnected: "Déconnecté",
        viewmore: "Voir plus", minimize: "Réduire", maximize: "Agrandir",
        close: "Fermer", open: "Ouvrir", cancel: "Annuler", save: "Enregistrer",
        rename: "Renommer", conversationname: "Nom de la conversation",
        conversationhistory: "Historique des conversations", chatmessages: "Messages du chat",
        noprevious: "Aucune conversation précédente", readreplies: "Lire les réponses à voix haute",
        startdictation: "Démarrer la dictée", stopdictation: "Arrêter la dictée",
        resetconversation: "Recommencer la conversation ici", loading: "Chargement du widget…",
        messagefeedback: "Avis sur le message", positivefeedback: "Avis positif",
        negativefeedback: "Avis négatif", ratethisanswer: "Notez cette réponse",
        writtenfeedback: "Commentaire écrit",
    },
} as const;

/** Reuse the Vue widget's translations instead of the Admin's separate catalog. */
export function widgetLanguage(value: unknown): WidgetLanguage {
    return value === "es" || value === "fr" ? value : "en";
}

/** Preserve Vue catalog wording, with candidate-only labels translated separately. */
export function widgetText(language: WidgetLanguage, key: WidgetKey | keyof typeof supplemental.en): string {
    if (key in en) return catalogs[language][key as WidgetKey] || en[key as WidgetKey];
    return supplemental[language][key as keyof typeof supplemental.en];
}

/** Keep the count in each language's natural star-rating word order. */
export function widgetStarLabel(language: WidgetLanguage, rating: number, maximum: number): string {
    if (language === "es") return `Valorar con ${rating} de ${maximum} estrellas`;
    if (language === "fr") return `Noter ${rating} sur ${maximum} étoiles`;
    return `Rate ${rating} of ${maximum} stars`;
}

/** Keep the history confirmation understandable before a destructive action. */
export function widgetHistoryConfirmation(
    language: WidgetLanguage, action: "delete" | "download", count: number,
): string {
    const noun = {
        en: count === 1 ? "conversation" : "conversations",
        es: count === 1 ? "conversación" : "conversaciones",
        fr: count === 1 ? "conversation" : "conversations",
    }[language];
    if (language === "es") return `${action === "delete" ? "¿Eliminar" : "¿Descargar"} ${count} ${noun}?`;
    if (language === "fr") return `${action === "delete" ? "Supprimer" : "Télécharger"} ${count} ${noun} ?`;
    return `${action === "delete" ? "Delete" : "Download"} ${count} ${noun}?`;
}
