import type { SaveData } from '../core/save.ts';

/** A wandering gallerist from Kraków; her name means "white" in Hindi. */
export const GALLERIST_NAME = 'Safed';

/** She calls out when Lomdi is near. Up to 100 characters each. */
export const GALLERIST_CALLS: readonly string[] = [
  'Pani Lomdi! Szukam talentów do mojej galerii!',
  'Kochana, masz chwilkę dla sztuki?',
  'Z Krakowa aż tutaj, a wszystko dla jednego obrazu!',
  'Mam zamówienie! Płacę Pędzlami, od ręki!',
  'Moja galeria czeka na świeżą kreskę. Na twoją!',
  'Pani Lomdi, ściany w galerii stoją puste!',
];

/** What she asks Lomdi to paint. Up to 60 characters each. */
export const SUBJECTS: readonly string[] = [
  'Główkę czosnku w pełnym słońcu',
  'Zachód słońca nad Gangesem',
  'Wampira, który się czegoś boi',
  'Kraków nocą',
  'Portret Hulii przy garach',
  'Słonia na festiwalu Holi',
  'Nietoperza w okularach',
  'Smoka wawelskiego na diecie czosnkowej',
  'Najpiękniejsze sari, jakie znasz',
  'Kota, który śpi na bazarze',
  'Morze, którego nigdy nie widziałaś',
  'Twój ulubiony deser',
  'Autoportret, ale z wąsami',
  'Kwiat lotosu o północy',
  'Coś, co pachnie czosnkiem',
  'Wampirzą rodzinę na wakacjach',
];

/** What she says when Lomdi comes to her, with the subject in the end. */
export const GALLERIST_ASK = 'Kochana, mam klienta, który zamówił obraz. Temat: ';

export const GALLERIST_LINES = {
  empty: 'Ależ tu nic nie ma! Nawet awangarda ma swoje granice. Dodaj coś jeszcze.',
  thanks: 'Cudowne! Powieszę to na honorowym miejscu. A teraz ruszam dalej. Do zobaczenia gdzieś po drodze!',
  failed: 'Ojej, nie udało się zapisać. Spróbujmy jeszcze raz za chwilę.',
} as const;

/** One commission in each level of a game; after it she has gone on. */
export const hasCommission = (save: Pick<SaveData, 'commissions'>, levelId: string): boolean => !save.commissions.includes(levelId);
