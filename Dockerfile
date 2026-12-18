ARG NODE_IMAGE=node:24-alpine

# ---- Stage 1: install and build ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build --if-present \
 && npm prune --omit=dev \
 && npm cache clean --force

# ---- Stage 2: hardened runtime ----
FROM ${NODE_IMAGE} AS runtime

# Patch OS packages, add an init for signal handling,
# and remove package managers that aren't needed at runtime
RUN apk upgrade --no-cache \
 && apk add --no-cache tini \
 && rm -rf /usr/local/lib/node_modules/npm \
           /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg

ENV NODE_ENV=production \
    PORT=4000

WORKDIR /app

# Files stay root-owned, so the app user can read but not modify them
COPY --from=build /app ./

# Numeric UID of the built-in "node" user (works with K8s runAsNonRoot)
USER 1000:1000

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]
