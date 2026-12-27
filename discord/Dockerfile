# Built from the repository root (see discord/compose.yaml): the bot makes invitation codes and reads the results with the game's own code.
FROM node:24-alpine
WORKDIR /app/discord
COPY discord/package.json discord/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server /app/server/
COPY src /app/src/
COPY public/districts/*.json /app/public/districts/
COPY package.json /app/package.json
COPY discord/layout.json ./
COPY discord/content content/
COPY discord/src src/
RUN mkdir /state && chown node:node /state
USER node
ENV DB_PATH=/data/garlic.db STATE_PATH=/state/state.json
CMD ["node", "src/main.ts"]
