<!-- Render theme inputs from the backend schema rather than duplicating its field list. -->
<script lang="ts">
    import { onMount } from "svelte";
    import { lang, translate } from "$lib/i18n";
    import { apiFetch } from "$lib/api-fetch";

    interface ThemeField {
        section?: string;
        type?: string;
        value?: unknown;
    }

    let { value = null, onchange }: { value?: Record<string, unknown> | null; onchange?: (next: Record<string, unknown>) => void } = $props();

    let defaults = $state<Record<string, ThemeField>>({});
    let dark = $state<Record<string, boolean>>({});

    const sections = $derived.by(() => {
        const grouped: Record<string, string[]> = {};
        for (const [key, field] of Object.entries(defaults)) {
            const section = field.section || "general";
            grouped[section] = [...(grouped[section] ?? []), key];
        }
        return grouped;
    });

    function sectionOf(key: string): string {
        return defaults[key]?.section || "general";
    }

    function current(key: string): string {
        const stored = value?.[key];
        const field = defaults[key];
        const source = stored ?? field?.value;
        if (source && typeof source === "object") {
            const pair = source as { light?: string; dark?: string };
            return (dark[sectionOf(key)] ? pair.dark : pair.light) ?? "";
        }
        return source === undefined || source === null ? "" : String(source);
    }

    function write(key: string, next: string) {
        const field = defaults[key];
        const previous = value?.[key] ?? field?.value;
        let stored: unknown = next;
        if (previous && typeof previous === "object" && ("light" in previous || "dark" in previous)) {
            const pair = { ...(previous as { light?: string; dark?: string }) };
            if (dark[sectionOf(key)]) pair.dark = next;
            else pair.light = next;
            stored = pair;
        }
        onchange?.({ ...(value ?? {}), [key]: stored });
    }

    function hex6(color: string): string {
        const match = /^#([0-9a-fA-F]{6})/.exec(color.trim());
        return match ? `#${match[1]}` : "#463075";
    }

    function gradientStops(gradient: string): [string, string] {
        const alpha = gradient.match(/#(?:[0-9a-fA-F]{8})/g);
        const plain = gradient.match(/#(?:[0-9a-fA-F]{6})/g);
        const found = alpha ?? plain ?? [];
        return [found[0] ?? "#463075", found[1] ?? "#220D44"];
    }

    function gradientCss(first: string, second: string): string {
        return `linear-gradient(135deg, ${first} 0%, ${second} 100%)`;
    }

    onMount(async () => {
        const response = await apiFetch("/back/api/widget/theme-defaults/");
        if (!response.ok) return;
        defaults = await response.json();
        if (!value || Object.keys(value).length === 0) {
            const initial: Record<string, unknown> = {};
            for (const [key, field] of Object.entries(defaults)) {
                initial[key] = field.value;
            }
            onchange?.(initial);
        }
    });
</script>

{#each Object.entries(sections) as [section, keys]}
    <section class="theme-section">
        {#if defaults[keys[0]]?.type === "color"}
            <div class="light-dark-switch">
                <span>{dark[section] ? "dark" : "light"}</span>
                <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(dark[section])}
                    aria-label={dark[section] ? "dark" : "light"}
                    onclick={() => (dark = { ...dark, [section]: !dark[section] })}
                >
                    <span></span>
                </button>
            </div>
        {/if}
        <h2>{translate($lang, section)}</h2>
        {#each keys as key}
            {@const field = defaults[key]}
            <label>
                {translate($lang, key)}
                {#if field?.type === "font"}
                    <span class="font-field">
                        <span class="preview" style:font={current(key)}>Aa</span>
                        <input type="text" value={current(key)} oninput={(event) => write(key, event.currentTarget.value)} />
                    </span>
                {:else if field?.type === "color"}
                    <span class="color-field">
                        <input type="color" value={hex6(current(key))} oninput={(event) => write(key, event.currentTarget.value)} />
                        <input type="text" value={current(key)} oninput={(event) => write(key, event.currentTarget.value)} />
                    </span>
                {:else if field?.type === "gradient"}
                    {@const stops = gradientStops(current(key))}
                    <span class="gradient-field">
                        <span class="gradient-stop">
                            <input type="color" value={hex6(stops[0])} oninput={(event) => write(key, gradientCss(event.currentTarget.value, stops[1]))} />
                            <input type="text" value={stops[0]} oninput={(event) => write(key, gradientCss(event.currentTarget.value, stops[1]))} />
                        </span>
                        <span class="gradient-stop">
                            <input type="color" value={hex6(stops[1])} oninput={(event) => write(key, gradientCss(stops[0], event.currentTarget.value))} />
                            <input type="text" value={stops[1]} oninput={(event) => write(key, gradientCss(stops[0], event.currentTarget.value))} />
                        </span>
                        <span class="gradient-preview">
                            <span class="swatch" style:background={gradientCss(stops[0], stops[1])}></span>
                            <span>{stops[0]} to {stops[1]}</span>
                        </span>
                    </span>
                {:else}
                    <input type="text" value={current(key)} oninput={(event) => write(key, event.currentTarget.value)} />
                {/if}
            </label>
        {/each}
    </section>
{/each}
