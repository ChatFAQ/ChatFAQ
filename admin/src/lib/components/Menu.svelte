<!-- Hide Ray-specific navigation until the backend reports that Ray is enabled. -->
<script lang="ts">
    import { page } from "$app/stores";
    import Icon from "$lib/components/Icon.svelte";
    import { lang, translate, type Lang } from "$lib/i18n";

    let { useRay = false }: { useRay?: boolean } = $props();
    let open = $state(false);

    const options: { code: Lang; label: string }[] = [
        { code: "en", label: "Language: EN" },
        { code: "es", label: "Lengua: ES" },
        { code: "fr", label: "Langue: FR" },
    ];

    const entries = [
        { href: "/", key: "dashboard", testid: "", icon: "house" },
        { href: "/labeling", key: "labeling", testid: "labeling", icon: "edit" },
        { href: "/data", key: "data", testid: "data", icon: "reading" },
        { href: "/ai_config", key: "aiconfig", testid: "AI config", icon: "set-up" },
        { href: "/widget_config", key: "widgetconfig", testid: "widget config", icon: "brush" },
        { href: "/stats", key: "stats", testid: "stats", icon: "data-line" },
        { href: "/user_management", key: "usermanagement", testid: "user management", icon: "user" },
    ];

    function choose(code: Lang) {
        lang.set(code);
        localStorage.setItem("chatfaq-lang", code);
        open = false;
    }

    function selected(href: string): boolean {
        const path = $page.url.pathname.replace(/\/$/, "") || "/";
        if (href === "/") return path === "/";
        return path === href || path.startsWith(`${href}/`);
    }
</script>

<nav class="menu">
    <div class="brand">
        <img src="/icons/chatfaq-cq-icon.svg" alt="" width="20" height="20" />
        <img src="/icons/chatfaq-icon.svg" alt="CHATFAQ" />
    </div>
    {#each entries as entry}
        <a class:selected={selected(entry.href)} data-testid={entry.testid || undefined} href={entry.href}>
            <Icon name={entry.icon} />
            {translate($lang, entry.key)}
        </a>
    {/each}
    {#if useRay}
        <a data-testid="task history" href="/task_history">
            <Icon name="clock" />
            {translate($lang, "taskhistory")}
        </a>
    {/if}
    <div class="menu-bottom">
        <div class="separator"></div>
        <div class="language">
            <button type="button" data-testid="language" onclick={() => (open = !open)}>
                {options.find((option) => option.code === $lang)?.label}
            </button>
            {#if open}
                <div class="language-options">
                    {#each options as option}
                        <button type="button" onclick={() => choose(option.code)}>{option.label}</button>
                    {/each}
                </div>
            {/if}
        </div>
        <div class="separator"></div>
        <a data-testid="log out" href="/logout">
            <Icon name="switch-button" />
            {translate($lang, "logout")}
        </a>
    </div>
</nav>
