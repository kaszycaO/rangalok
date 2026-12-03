import { createApp } from './app.ts';
import { backUp } from './backup.ts';
import { openDatabase } from './db.ts';

const { DB_PATH = 'garlic.db', PORT = '8090', HOST = '127.0.0.1', COOKIE_PATH = '/', COOKIE_SECURE, BACKUP_DIR } = process.env;

const db = openDatabase(DB_PATH);
const server = createApp(db, { cookiePath: COOKIE_PATH, secure: COOKIE_SECURE === '1' });
server.listen(Number(PORT), HOST, () => console.log(`API on ${HOST}:${PORT}`));

if (BACKUP_DIR !== undefined) {
  const copy = (): void => {
    try {
      backUp(db, BACKUP_DIR);
    } catch (error) {
      console.error('Backup failed', error);
    }
  };
  copy();
  setInterval(copy, 60 * 60 * 1000);
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
    server.closeAllConnections();
  });
}
