import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const candidate = readFileSync(new URL("../src/lib/widget/Candidate.svelte", import.meta.url), "utf8");

test("custom iframe layout flags reach the rendered message card", () => {
    for (const [option, cssClass] of [
        ["fullWidth", "full-width"],
        ["mobileNoMargins", "mobile-no-margins"],
        ["desktopNoMargins", "desktop-no-margins"],
        ["noPadding", "no-padding"],
    ]) {
        assert.ok(candidate.includes(`class:${cssClass}={iframeConfig?.${option} === true}`), option);
    }
    assert.match(candidate, /<EmbeddedMessage source=\{iframeConfig\.src\}/);
});

test("mobile and desktop margin flags apply only at their respective widths", () => {
    assert.match(candidate, /@media \(max-width: 600px\) \{\s*\.message-entry\.embedded-frame\.mobile-no-margins \{[^}]*margin-inline: 5px;/);
    assert.match(candidate, /@media \(min-width: 601px\) \{\s*\.message-entry\.embedded-frame\.desktop-no-margins \{[^}]*margin-inline: 5px;/);
    assert.match(candidate, /\.message-entry\.embedded-frame\.full-width \{[^}]*max-width: 100%;/);
    assert.match(candidate, /\.message-entry\.embedded-frame\.no-padding \{ padding: 0; \}/);
});
