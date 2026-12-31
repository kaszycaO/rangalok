/** The projects of Postać gracza kept with the Konto, and which ready characters she has (docs/Fale-multiplayer.md §2). */
import { CLOUD_KEYS } from '../account/cloudStorage';
import { isChoice, type Step, type Story } from '../story/types';
import { characterItem, DESIGNS, parseCharacters, READY_IDS, readyOf, SHADES, type Characters, type Look, type ReadyId } from '../sim/looks';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export class CharacterStore {
  private readonly storage: KeyValueStorage | null;
  private data: Characters;

  constructor(storage: KeyValueStorage | null) {
    this.storage = storage;
    this.data = parseCharacters(storage?.getItem(CLOUD_KEYS.characters) ?? null);
  }

  get characters(): Characters {
    return { designs: [...this.data.designs], chosen: this.data.chosen, shades: [...this.data.shades], classId: this.data.classId, wheel: [...this.data.wheel] };
  }

  /** The look she plays in Fale. */
  get chosen(): Look {
    return this.data.designs[this.data.chosen]!;
  }

  /** False when it could not be saved: then nothing has changed. */
  save(characters: Characters): boolean {
    const before = this.data;
    this.data = parseCharacters(JSON.stringify({ ...characters, designs: characters.designs.slice(0, DESIGNS), shades: characters.shades.slice(-SHADES) }));
    try {
      this.storage?.setItem(CLOUD_KEYS.characters, JSON.stringify(this.data));
      return true;
    } catch {
      this.data = before;
      return false;
    }
  }
}

/** Everyone who speaks in the given Scenki, also in the replies of choices. */
export function speakersOf(story: Pick<Story, 'scenes'>, seen: (sceneId: string) => boolean): Set<string> {
  const speakers = new Set<string>();
  const walk = (steps: readonly Step[]): void => {
    for (const step of steps) {
      if ('speaker' in step) speakers.add(step.speaker);
      else if (isChoice(step)) for (const { reply } of step.options) walk(reply);
    }
  };
  for (const [id, scene] of Object.entries(story.scenes)) if (seen(id)) walk(scene.steps);
  return speakers;
}

/**
 * Ready characters she may play (§2.2): those of the story once they have spoken in a Scenka of her Kronika, the
 * others once bought in the Sklep or given for a Fala reached; they are kept in the account's room.
 */
export function unlockedCharacters(story: Pick<Story, 'scenes'>, seen: (sceneId: string) => boolean, owns: (id: string) => boolean): Set<ReadyId> {
  const speakers = speakersOf(story, seen);
  return new Set(READY_IDS.filter((id) => {
    const { unlock } = readyOf(id);
    if (unlock.kind === 'milestone' && unlock.after !== undefined && !seen(unlock.after)) return false;
    // A Skin is in the wallet of the server (§20), never in the room.
    if (unlock.kind === 'bread') return false;
    return owns(characterItem(id)) || (unlock.kind === 'story' && speakers.has(unlock.speaker));
  }));
}
