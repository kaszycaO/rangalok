# Built from the repository root (see compose.yaml): the servers share the simulation in src/ with the game.
FROM node:24-alpine
WORKDIR /app
# Only ws, at the version of the root package.json: the game's own dependencies (Phaser) stay out.
COPY package.json /tmp/root.json
RUN node -e "const { ws } = require('/tmp/root.json').dependencies; require('fs').writeFileSync('package.json', JSON.stringify({ type: 'module', dependencies: { ws } }))" \
 && npm install --omit=dev --no-audit --no-fund && rm /tmp/root.json
COPY src src/
# The match server reads the waves, the Dzielnice and the Krainy of the game.
COPY public/waves public/waves/
COPY public/districts public/districts/
COPY public/lands public/lands/
COPY server server/
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=8090 DB_PATH=/data/garlic.db BACKUP_DIR=/data/backups COOKIE_PATH=/garlic/api/ COOKIE_SECURE=1 PUBLIC_DIR=/app/public/
CMD ["node", "server/main.ts"]
