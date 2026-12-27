/** "1 osoba", "3 osoby", "6 osób" */
export function people(count: number): string {
  if (count === 1) return '1 osoba';
  const few = count % 10 >= 2 && count % 10 <= 4 && !(count % 100 >= 12 && count % 100 <= 14);
  return `${count} ${few ? 'osoby' : 'osób'}`;
}
