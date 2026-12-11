/** Keep documented :root overrides inside one widget instead of styling the host page. */
export function scopedCustomCss(css: string, scope: string): string {
    const host = `.candidate-host[data-chatfaq-theme-scope="${scope}"]`;
    return `@scope (${host}) { ${css.replaceAll(":root", `:scope[data-chatfaq-theme-scope="${scope}"]`)} }`;
}
