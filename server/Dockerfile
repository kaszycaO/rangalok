FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node . server/
RUN mkdir /data && chown node:node /data && echo '{"type":"module"}' > package.json
USER node
ENV HOST=0.0.0.0 PORT=8090 DB_PATH=/data/garlic.db BACKUP_DIR=/data/backups COOKIE_PATH=/garlic/api/ COOKIE_SECURE=1
CMD ["node", "server/main.ts"]
