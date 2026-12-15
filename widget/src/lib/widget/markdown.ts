import MarkdownIt from "markdown-it";
import hljs from "highlight.js";

/** Match the Vue widget's MarkdownIt defaults while keeping raw HTML disabled. */
function escapeHtml(text: string): string {
    return text.replace(/[&<>"']/g, (char) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char] ?? char);
}

const markdown: MarkdownIt = new MarkdownIt({
    html: false,
    highlight(code, language): string {
        const supported = language && hljs.getLanguage(language);
        let highlighted: string;
        try {
            highlighted = supported
                ? hljs.highlight(code, { language }).value
                : escapeHtml(code);
        } catch {
            highlighted = escapeHtml(code);
        }
        const label = escapeHtml(supported ? language : "code");
        return `<div class="code-block"><div class="code-header"><span>${label}</span>`
            + `<button type="button" class="copy-code-button" data-code="${encodeURIComponent(code)}">Copy code</button></div>`
            + `<pre><code>${highlighted}</code></pre></div>`;
    },
});

export function renderMarkdown(content: string): string {
    return markdown.render(content);
}
