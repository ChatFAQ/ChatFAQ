FROM modelw/base:2026.10

# The Admin consumes the same local widget package that standalone embeds use.
RUN mkdir -p /code/admin /code/widget
WORKDIR /code/admin
COPY --chown=user widget/package.json widget/pnpm-lock.yaml widget/pnpm-workspace.yaml /code/widget/
COPY --chown=user admin/package.json admin/pnpm-lock.yaml admin/pnpm-workspace.yaml ./
RUN CI=true corepack pnpm install --frozen-lockfile --ignore-scripts

WORKDIR /code/widget
RUN CI=true corepack pnpm install --frozen-lockfile --ignore-scripts
COPY --chown=user widget/ ./
RUN corepack pnpm run package

WORKDIR /code/admin
COPY --chown=user admin/ ./
RUN corepack pnpm run test
RUN modelw-docker build

# Configure PUBLIC_CHATFAQ_WS when the ingress does not proxy WebSocket upgrades.
CMD ["modelw-docker", "serve"]
