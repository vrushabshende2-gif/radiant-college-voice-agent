FROM node:22-bookworm-slim AS production

WORKDIR /app

COPY client/package.json client/package-lock.json ./client/
RUN npm --prefix client ci

COPY server/package.json server/package-lock.json ./server/
RUN npm --prefix server ci --omit=dev

COPY . .
RUN npm run build && mkdir -p /data/uploads

ENV NODE_ENV=production \
    PORT=3001 \
    DATABASE_PATH=/data/voice-agent.sqlite \
    UPLOADS_DIR=/data/uploads

VOLUME ["/data"]
EXPOSE 3001

CMD ["npm", "--prefix", "server", "start"]
