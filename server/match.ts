import { openDatabase } from './db.ts';
import { createMatchServer } from './matches.ts';

const { DB_PATH = 'garlic.db', PORT = '8092', HOST = '127.0.0.1', PUBLIC_DIR = 'public/' } = process.env;

// The same database as the API: sessions to check, and later the Ranking to write.
const db = openDatabase(DB_PATH);
const matches = createMatchServer(db, { publicDir: PUBLIC_DIR });
matches.server.listen(Number(PORT), HOST, () => console.log(`Matches on ${HOST}:${PORT}`));

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    matches.close();
    db.close();
    process.exit(0);
  });
}
