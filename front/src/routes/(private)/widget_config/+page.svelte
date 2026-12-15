<!-- Keep widget configuration and its live preview reachable from the same route. -->
<script lang="ts">
    import ResourceView from "$lib/components/ResourceView.svelte";
    import WidgetPreview from "$lib/components/WidgetPreview.svelte";
    import { lang, translate } from "$lib/i18n";

    let tab = $state("widget");
</script>

{#snippet widgetPreview(form: Record<string, unknown>)}
    {#key `${form.title ?? ""}:${form.subtitle ?? ""}`}
        <WidgetPreview title={String(form.title ?? "")} subtitle={String(form.subtitle ?? "")} />
    {/key}
{/snippet}

{#snippet themePreview(form: Record<string, unknown>)}
    <WidgetPreview
        title="Hello there 👋"
        subtitle="How can we help you?"
        themeData={typeof form.data === "object" && form.data !== null ? form.data as Record<string, unknown> : null}
    />
{/snippet}

<h1>{translate($lang, "widgetconfig")}</h1>
<div role="tablist">
    <button type="button" role="tab" aria-selected={tab === "widget"} onclick={() => (tab = "widget")}>
        {translate($lang, "widget")}
    </button>
    <button type="button" role="tab" aria-selected={tab === "theme"} onclick={() => (tab = "theme")}>
        {translate($lang, "theme")}
    </button>
</div>

{#if tab === "widget"}
    <ResourceView
        readableName={translate($lang, "widget")}
        apiUrl="/back/api/widget/widgets/"
        preview={widgetPreview}
        widgetScript={true}
        cardProps={{
            domain: translate($lang, "domain"),
            fsm_def: translate($lang, "fsmdef"),
        }}
        columns={[
            { key: "name", label: translate($lang, "name") },
            { key: "domain", label: translate($lang, "domain") },
            { key: "fsm_def", label: translate($lang, "fsmdef") },
        ]}
        sections={[
            {
                title: translate($lang, "general"),
                fields: ["name", "domain", "fsm_def", "chatfaq_ws", "lang"],
            },
            {
                title: translate($lang, "look & feel"),
                fields: [
                    "title",
                    "subtitle",
                    "full_screen",
                    "only_chat",
                    "start_small_mode",
                    "start_with_history_closed",
                    "disable_day_night_mode",
                    "enable_logout",
                    "hide_sources",
                    "show_tool_messages",
                    "sources_first",
                    "stick_input_prompt",
                    "fit_to_parent",
                    "allow_attachments",
                ],
            },
            {
                title: translate($lang, "interfacing"),
                fields: [
                    "speech_recognition",
                    "speech_recognition_lang",
                    "speech_recognition_auto_send",
                    "speech_recognition_always_on",
                    "speech_recognition_phrase_activation",
                    "speech_recognition_beep",
                    "speech_recognition_interim_results",
                    "speech_synthesis",
                    "speech_synthesis_pitch",
                    "speech_synthesis_rate",
                    "speech_synthesis_voices",
                    "speech_synthesis_enabled_by_default",
                ],
            },
            {
                title: translate($lang, "advanced"),
                fields: ["custom_css", "initial_conversation_metadata", "custom_i_framed_msgs", "enable_resend"],
            },
            { title: translate($lang, "theme"), fields: ["theme"] },
            { title: translate($lang, "authentication"), fields: ["authentication_required"] },
            { title: translate($lang, "script"), fields: ["script"] },
        ]}
    />
{:else}
    <ResourceView
        readableName={translate($lang, "theme")}
        apiUrl="/back/api/widget/themes/"
        preview={themePreview}
        cardProps={{}}
        columns={[{ key: "name", label: translate($lang, "name") }]}
        sections={[{ title: translate($lang, "general"), fields: ["name"] }]}
        themeField={true}
    />
{/if}
