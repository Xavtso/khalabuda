# Один образ на app і worker: різняться лише командою в docker-compose.yml.
FROM node:24-alpine AS base
# Рушію міграцій Prisma потрібен openssl.
RUN apk add --no-cache openssl
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM base
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# Тека для фото має належати node ще в образі: Docker скопіює власника в новий том.
RUN mkdir -p /data/files && chown node:node /data/files
COPY --from=build /app/package.json /app/next.config.ts /app/prisma.config.ts /app/tsconfig.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/src ./src
USER node
EXPOSE 3000
CMD ["node_modules/.bin/next", "start", "-p", "3000"]
