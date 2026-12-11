FROM modelw/base:2026.10

COPY --chown=user package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN CI=true corepack pnpm install --frozen-lockfile --ignore-scripts
COPY --chown=user . .
RUN corepack pnpm run test
RUN modelw-docker build

CMD ["modelw-docker", "serve"]
