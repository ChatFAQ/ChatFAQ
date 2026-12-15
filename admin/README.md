# ChatFAQ Admin (SvelteKit)

The Admin lives in `admin/` and consumes the Svelte implementation from
`widget/` as a local package. Widget previews use that package, not a second
copy of its source.

## Local checks

From the repository root, install both projects and build the widget before
running the Admin. Both pin pnpm 10.29.2 (`corepack pnpm` or `npx pnpm@10.29.2`):

```sh
pnpm --dir widget install --frozen-lockfile --ignore-scripts
pnpm --dir widget run package
pnpm --dir admin install --frozen-lockfile --ignore-scripts
pnpm --dir admin run test
pnpm --dir admin run check
pnpm --dir admin run build
```

Build the Admin image from the repository root:
`docker build -f admin/Dockerfile -t chatfaq-admin .`. The Admin build copies
the widget UMD bundle to `/widget/chatfaq-widget.umd.js` for external embeds.
External hosts must supply browser-reachable HTTP and WebSocket backend origins.

## Runtime

`API_URL` is the server-side Django origin (default `http://127.0.0.1:8000`).
The browser uses same-origin HTTP `/back` requests, proxied by the Node hook
or an ingress. The standalone demo is served from `widget/` on
`/demo?widget_id=<id>`. For local Docker testing, `API_URL` must be reachable
**from the container**: the default `127.0.0.1:8000` only works with host
networking, not a bridged container. A WS 101 alone does not establish that
the HTTP configuration request succeeded.

`PUBLIC_CHATFAQ_WS` is the browser-reachable WebSocket origin, for example
`wss://backend.example.org` (no `/back/ws` suffix). Set it when serving
`adapter-node` directly: the Node hook proxies HTTP, **not WebSocket upgrades**.
If an ingress already routes `/back/ws` to Django, the default same-origin
WebSocket URL works. The development Vite proxy handles WebSocket upgrades.

Do not point an HTTPS page at a `ws://` origin; use `wss://`.
