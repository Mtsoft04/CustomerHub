FROM node:26.10.0-bookworm-slim@sha256:3ffc19ea878019d9e9ae8971732ad4a03cda44f167107173174b60ed7c65bed3 AS build
WORKDIR /src
RUN npm install --global pnpm@12.23.0
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
RUN --mount=type=cache,id=customerhub-pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter @customerhub/api --filter web
COPY apps/api ./apps/api
COPY apps/web ./apps/web

FROM build AS api-build
RUN pnpm --filter @customerhub/api build
RUN --mount=type=cache,id=customerhub-pnpm,target=/root/.local/share/pnpm/store \
    pnpm --filter @customerhub/api --prod deploy --legacy /runtime

FROM node:26.10.0-bookworm-slim@sha256:3ffc19ea878019d9e9ae8971732ad4a03cda44f167107173174b60ed7c65bed3 AS api
WORKDIR /app
ENV NODE_ENV=production CUSTOMER_UPLOAD_DIRECTORY=/data/customer-files
RUN apt-get update \
    && apt-get install --yes --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=api-build /runtime/package.json ./
COPY --from=api-build /runtime/node_modules ./node_modules
COPY --from=api-build /src/apps/api/dist ./dist
COPY infrastructure/docker/release/with-db-secret.sh /usr/local/bin/with-db-secret
RUN install -d -o node -g node -m 0700 /data/customer-files
USER node
ENTRYPOINT ["/usr/local/bin/with-db-secret"]
CMD ["node", "dist/main.js"]

FROM build AS migration
WORKDIR /src/apps/api
ENV NODE_ENV=production
RUN apt-get update \
    && apt-get install --yes --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && node node_modules/prisma/build/index.js --version
COPY infrastructure/docker/release/with-db-secret.sh /usr/local/bin/with-db-secret
USER node
ENTRYPOINT ["/usr/local/bin/with-db-secret"]
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

FROM build AS web-build
RUN pnpm --filter web build

FROM nginx:1.28-alpine@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236 AS web
COPY --from=web-build /src/apps/web/dist /usr/share/nginx/html
COPY infrastructure/docker/release/nginx.conf /etc/nginx/nginx.conf
USER nginx
ENTRYPOINT ["nginx", "-g", "daemon off;"]
