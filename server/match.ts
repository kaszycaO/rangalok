import { openDatabase } from './db.ts';
import { createMatchServer } from './matches.ts';
import { clearMatchStatus, prepareStatus, writeMatchStatus } from './status.ts';
import { STATUS_EVERY } from '../src/sim/serverStatus.ts';
import { startWatchdog } from './watchdog.ts';

const { DB_PATH = 'garlic.db', PORT = '8092', HOST = '127.0.0.1', PUBLIC_DIR = 'public/' } = process.env;

// The same database as the API: sessions to check, and later the Ranking to write.
const db = openDatabase(DB_PATH);
// A stuck process is ended, so that Docker starts it again.
startWatchdog('Matches');
const matches = createMatchServer(db, { publicDir: PUBLIC_DIR });
matches.server.listen(Number(PORT), HOST, () => console.log(`Matches on ${HOST}:${PORT}`));

// For the admin panel, which the API serves: the Mecze and Poczekalnie live only in this process.
prepareStatus(db);
const report = (): void => {
  try {
    writeMatchStatus(db, matches.status());
  } catch (error) {
    console.error('The status was not written', error);
  }
};
report();
const reporting = setInterval(report, STATUS_EVERY);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    clearInterval(reporting);
    matches.close();
    try {
      clearMatchStatus(db);
    } catch {
      // The panel will see it as silent instead.
    }
    db.close();
    process.exit(0);
  });
}
