# ActiveSeed ChatFAQ SvelteKit front

This front and the `chatfaq-widget` npm package use the same Svelte widget
source. The package keeps the public custom-element and constructor names.

## Local checks

From the repository root, install the front's dependencies, then build the
package and application. The front pins pnpm 10.29.2 (`corepack pnpm` or
`npx pnpm@10.29.2`):

```sh
cd front
pnpm install --frozen-lockfile --ignore-scripts
pnpm --dir ../widget run package
pnpm run test
pnpm run check
pnpm run build
```

The front links `../widget`; the package is built from `front/src/lib/widget/`
without a separate Vue implementation. Build the image from the repository
root: `docker build -f front/Dockerfile -t chatfaq-front .`. `pnpm run build`
copies the Svelte UMD bundle to `/widget/chatfaq-widget.umd.js` for external
embeds. External hosts must supply browser-reachable HTTP and WebSocket
backend origins.

## Runtime

`API_URL` is the server-side Django origin (default `http://127.0.0.1:8000`).
The browser uses same-origin HTTP `/back` requests, proxied by the Node hook
or an ingress. `/demo?widget_id=<id>` mounts the canonical Svelte widget.
For local Docker testing, `API_URL` must be reachable
**from the container**: the default `127.0.0.1:8000` only works with host
networking, not a bridged container. A WS 101 alone does not establish that
the HTTP configuration request succeeded.

`PUBLIC_CHATFAQ_WS` is the browser-reachable WebSocket origin, for example
`wss://backend.example.org` (no `/back/ws` suffix). Set it when serving
`adapter-node` directly: the Node hook proxies HTTP, **not WebSocket upgrades**.
If an ingress already routes `/back/ws` to Django, the default same-origin
WebSocket URL works. The development Vite proxy handles WebSocket upgrades.

Do not point an HTTPS page at a `ws://` origin; use `wss://`.
