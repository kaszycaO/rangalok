/** "1 osoba", "3 osoby", "6 osób" */
export function people(count: number): string {
  if (count === 1) return '1 osoba';
  const few = count % 10 >= 2 && count % 10 <= 4 && !(count % 100 >= 12 && count % 100 <= 14);
  return `${count} ${few ? 'osoby' : 'osób'}`;
}

/** "1 Kraina", "3 Krainy", "5 Krain" */
export function krainy(count: number): string {
  if (count === 1) return '1 Kraina';
  const few = count % 10 >= 2 && count % 10 <= 4 && !(count % 100 >= 12 && count % 100 <= 14);
  return `${count} ${few ? 'Krainy' : 'Krain'}`;
}

const LINES = 8;
/** At most a few lines: a field of an embed holds 1024 characters. */
export const list = (lines: string[]): string => [...lines.slice(0, LINES), ...(lines.length > LINES ? [`…i ${lines.length - LINES} więcej`] : [])].join('\n');

export const lobbyLine = ({ code, place, members }: { code: string; place: string; members: number }): string => `${place}: ${people(members)}, kod **${code}**`;
