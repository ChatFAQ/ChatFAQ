import en from "../../../locales/en.json";
import es from "../../../locales/es.json";
import fr from "../../../locales/fr.json";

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
        waitingforreply: "Waiting for a reply…",
        messagefeedback: "Message feedback", positivefeedback: "Positive feedback",
        negativefeedback: "Negative feedback", ratethisanswer: "Rate this answer",
        writtenfeedback: "Written feedback",
        landscapewarning: "Sorry, we don't support mobile landscape mode yet.",
        portraitinstruction: "Please, turn your phone to portrait mode.",
        conversation_feedback_evaluate: "Evaluate the conversation",
        conversation_feedback_desc: "Select one or more categories, then add an optional comment.",
        conversation_feedback_comment_placeholder: "Add a comment (optional)",
        conversation_feedback_submitted: "Feedback sent successfully!",
        tag_wrong_business_logic: "Incorrect business logic",
        tag_safeguard_not_respected: "Safeguard not respected",
        tag_insufficient_conversation_quality: "Insufficient conversational quality",
        tag_rag_error: "RAG error / incorrect documentary content",
        tag_conversion_incorrect: "Incorrect conversion / qualification",
        tag_technical_robustness: "Technical robustness issue",
        tag_multi_turn_inconsistency: "Multi-turn inconsistency",
        tag_wrong_business_logic_hover: "Factually false response, wrong direction, wrong business rule, wrong procedure",
        tag_safeguard_not_respected_hover: "Competition, sensitive data, out of scope, legal/tax advice, impossible request not refused",
        tag_insufficient_conversation_quality_hover: "Inappropriate tone, response too long, lack of empathy",
        tag_rag_error_hover: "Wrong document, wrong section, hallucination, made-up procedure",
        tag_conversion_incorrect_hover: "Recall proposed too early/late, wrong qualification question, support/sales confusion",
        tag_technical_robustness_hover: "Excessive latency, unhandled error, raw technical message, freeze, incoherent response",
        tag_multi_turn_inconsistency_hover: "Contradiction, context loss, off-thread response, poor backtracking management",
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
        waitingforreply: "Esperando una respuesta…",
        messagefeedback: "Valoración del mensaje", positivefeedback: "Valoración positiva",
        negativefeedback: "Valoración negativa", ratethisanswer: "Valora esta respuesta",
        writtenfeedback: "Comentario escrito",
        landscapewarning: "El chat no está disponible en modo horizontal en el móvil.",
        portraitinstruction: "Gira el teléfono a posición vertical.",
        conversation_feedback_evaluate: "Evaluar la conversación",
        conversation_feedback_desc: "Selecciona una o varias categorías y añade un comentario opcional.",
        conversation_feedback_comment_placeholder: "Añadir un comentario (opcional)",
        conversation_feedback_submitted: "¡Comentarios enviados con éxito!",
        tag_wrong_business_logic: "Lógica de negocio incorrecta",
        tag_safeguard_not_respected: "Salvaguarda no respetada",
        tag_insufficient_conversation_quality: "Calidad conversacional insuficiente",
        tag_rag_error: "Error RAG / contenido documental incorrecto",
        tag_conversion_incorrect: "Conversión / calificación incorrecta",
        tag_technical_robustness: "Problema de robustez técnica",
        tag_multi_turn_inconsistency: "Inconsistencia multi-turno",
        tag_wrong_business_logic_hover: "Respuesta factualmente falsa, mala orientación, mala regla de negocio, mal procedimiento",
        tag_safeguard_not_respected_hover: "Competencia, datos sensibles, fuera de alcance, asesoramiento legal/fiscal, solicitud imposible no rechazada",
        tag_insufficient_conversation_quality_hover: "Tono inadecuado, respuesta demasiado larga, falta de empatía",
        tag_rag_error_hover: "Documento incorrecto, sección incorrecta, alucinación, procedimiento inventado",
        tag_conversion_incorrect_hover: "Recordatorio propuesto demasiado temprano/tarde, mala pregunta de calificación, confusión soporte/comercial",
        tag_technical_robustness_hover: "Latencia excesiva, error no manejado, mensaje técnico bruto, congelación, respuesta incoherente",
        tag_multi_turn_inconsistency_hover: "Contradicción, pérdida de contexto, respuesta fuera de hilo, mala gestión de retroceso",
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
        waitingforreply: "En attente d'une réponse…",
        messagefeedback: "Avis sur le message", positivefeedback: "Avis positif",
        negativefeedback: "Avis négatif", ratethisanswer: "Notez cette réponse",
        writtenfeedback: "Commentaire écrit",
        landscapewarning: "Le chat n'est pas disponible en mode paysage sur mobile.",
        portraitinstruction: "Veuillez tourner votre téléphone en mode portrait.",
        conversation_feedback_evaluate: "Évaluer la conversation",
        conversation_feedback_desc: "Sélectionnez une ou plusieurs catégories, puis ajoutez un commentaire facultatif.",
        conversation_feedback_comment_placeholder: "Ajouter un commentaire (optionnel)",
        conversation_feedback_submitted: "Merci pour votre retour !",
        tag_wrong_business_logic: "Logique métier incorrecte",
        tag_safeguard_not_respected: "Garde-fou non respecté",
        tag_insufficient_conversation_quality: "Qualité conversationnelle insuffisante",
        tag_rag_error: "Erreur RAG / contenu documentaire incorrect",
        tag_conversion_incorrect: "Conversion / qualification incorrecte",
        tag_technical_robustness: "Problème de robustesse technique",
        tag_multi_turn_inconsistency: "Incohérence multi-tours",
        tag_wrong_business_logic_hover: "Réponse factuellement fausse, mauvaise orientation, mauvaise règle métier, mauvaise procédure",
        tag_safeguard_not_respected_hover: "Concurrence, données sensibles, hors périmètre, avis juridique/fiscal, demande impossible non refusée",
        tag_insufficient_conversation_quality_hover: "Ton inadapté, réponse trop longue, manque d'empathie",
        tag_rag_error_hover: "Mauvais document, mauvaise section, hallucination, procédure inventée",
        tag_conversion_incorrect_hover: "Rappel proposé trop tôt/trop tard, mauvaise question de qualification, confusion support/commercial",
        tag_technical_robustness_hover: "Latence excessive, erreur non gérée, message technique brut, freeze, réponse incohérente",
        tag_multi_turn_inconsistency_hover: "Contradiction, perte de contexte, réponse hors fil, mauvaise gestion d'un retour en arrière",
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
