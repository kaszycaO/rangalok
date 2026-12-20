import { createApp } from './app.ts';
import { backUp } from './backup.ts';
import { openDatabase } from './db.ts';
import { startWatchdog } from './watchdog.ts';

const { DB_PATH = 'garlic.db', PORT = '8090', HOST = '127.0.0.1', COOKIE_PATH = '/', COOKIE_SECURE, BACKUP_DIR } = process.env;

const db = openDatabase(DB_PATH);
// A stuck process is ended, so that Docker starts it again.
startWatchdog('API');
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
