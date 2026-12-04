import type { SaveData } from '../core/save.ts';
import { HEROINE_ID, type ChoiceStep, type Line, type Step } from '../story/types.ts';

/** A wandering gallerist from Kraków; her name means "white" in Hindi. */
export const GALLERIST_NAME = 'Safed';
/** Her character id in the story, for conversations. */
export const GALLERIST_ID = 'safed';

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

/** The choice of her conversations: Lomdi paints now or later. Never saved, it only leads the conversation. */
export const PAINT_CHOICE = 'safed-paint';
export const PAINT_NOW = 'now';

const say = (text: string): Line => ({ speaker: GALLERIST_ID, text });
const lomdi = (text: string): Line => ({ speaker: HEROINE_ID, text });
const askToPaint = (now: string, later: string): ChoiceStep => ({
  choice: PAINT_CHOICE,
  character: GALLERIST_ID,
  options: [
    { id: PAINT_NOW, text: now, sentiment: 0, reply: [say('Wspaniale! Płótno już czeka, farby też.')] },
    { id: 'later', text: later, sentiment: 0, reply: [say('Będę tu spacerować. Tylko nie każ mi czekać za długo, kochana!')] },
  ],
});

/** When Lomdi comes to her: the commission, or a question about the painting already begun. */
export function askSteps(subject: string, begun: boolean): Step[] {
  if (begun) return [say('No i jak tam, kochana? Obraz już prawie gotowy?'), say(`Pamiętasz temat? ${subject}.`), askToPaint('Maluję dalej!', 'Jeszcze chwilka.')];
  return [
    say('Pani Lomdi! Szukałam pani od samego Krakowa!'),
    say(`Mam klienta, który zamówił obraz. Temat: ${subject}.`),
    say('Zapłacę od 5 do 20 Pędzli, zależnie od tego, ile w nim pracy.'),
    askToPaint('Biorę pędzel!', 'Może później.'),
  ];
}

export type HandOver = 'empty' | 'failed' | 'paid';

/** When Lomdi gives her the painting. */
export function handOverSteps(result: HandOver, reward: number): Step[] {
  if (result === 'empty') return [lomdi('Proszę, gotowe!'), say('Ależ tu nic nie ma! Nawet awangarda ma swoje granice. Dodaj coś jeszcze.')];
  if (result === 'failed') return [say('Ojej, coś mi się pomieszało w notesie. Spróbujmy jeszcze raz za chwilę.')];
  return [
    lomdi('Proszę, gotowe!'),
    say('Cudowne! Powieszę to na honorowym miejscu.'),
    { narration: `Safed płaci ${reward} Pędzli.` },
    say('A teraz ruszam dalej. Do zobaczenia gdzieś po drodze!'),
  ];
}

/** One commission in each level of a game; after it she has gone on. */
export const hasCommission = (save: Pick<SaveData, 'commissions'>, levelId: string): boolean => !save.commissions.includes(levelId);
