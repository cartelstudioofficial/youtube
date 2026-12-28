FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund
COPY server server
COPY web web
RUN npm run build -w server && npm run build -w web

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/sdk server/sdk
COPY --from=build /app/web/dist web/dist
COPY storage storage
COPY scripts/precompress-game-assets.mjs scripts/
RUN node scripts/precompress-game-assets.mjs
WORKDIR /app/server
EXPOSE 5174 5175
CMD ["node", "dist/index.js"]
