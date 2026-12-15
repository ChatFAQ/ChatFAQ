FROM modelw/base:2026.10

# Build with repository-root context so the front links this widget's source.
RUN mkdir -p /code/front /code/widget
WORKDIR /code/front
COPY --chown=user front/ ./
COPY --chown=user widget/ /code/widget/
RUN CI=true corepack pnpm install --frozen-lockfile --ignore-scripts
RUN corepack pnpm --dir ../widget run package
RUN corepack pnpm run test
RUN modelw-docker build

# Set PUBLIC_CHATFAQ_WS=ws(s)://<public-backend-host> at runtime unless
# the ingress routes same-origin /back/ws WebSocket upgrades to Django.
CMD ["modelw-docker", "serve"]
