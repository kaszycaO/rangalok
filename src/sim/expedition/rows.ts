/**
 * Tables of whole numbers by id, sent as changes only: what stands still costs nothing. The line is TCP, so what was
 * sent has come, in order; both ends keep the last rows.
 *
 * Written flat: how much greater the id is than the one before, a mask of the changed fields (0: the row is gone),
 * then the change of each of them.
 */
export type Row = readonly number[];

export class RowWriter {
  private last = new Map<number, Row>();
  private readonly fields: number;

  constructor(fields: number) {
    this.fields = fields;
  }

  has(id: number): boolean {
    return this.last.has(id);
  }

  /** Undefined when nothing changed. */
  write(rows: ReadonlyMap<number, Row>): number[] | undefined {
    const out: number[] = [];
    const all = 2 ** this.fields - 1;
    let previous = 0;
    for (const id of [...new Set([...this.last.keys(), ...rows.keys()])].sort((a, b) => a - b)) {
      const now = rows.get(id);
      const before = this.last.get(id);
      let mask = 0;
      // A new row goes whole, or one full of zeros would look like one gone.
      if (now) for (let at = 0; at < this.fields; at++) if (!before || now[at] !== before[at]) mask |= 1 << at;
      if (now && mask === 0) continue;
      out.push(id - previous, before ? mask : all);
      previous = id;
      if (now) for (let at = 0; at < this.fields; at++) if (mask & (1 << at)) out.push(now[at]! - (before?.[at] ?? 0));
    }
    this.last = new Map(rows);
    return out.length > 0 ? out : undefined;
  }
}

export class RowReader {
  /** Rows are replaced, never changed: a view made from them earlier stays as it was. */
  readonly rows = new Map<number, Row>();
  private readonly fields: number;

  constructor(fields: number) {
    this.fields = fields;
  }

  read(data: readonly number[] | undefined): void {
    if (!data) return;
    let id = 0;
    for (let at = 0; at < data.length; ) {
      id += data[at++]!;
      const mask = data[at++]!;
      if (mask === 0) {
        this.rows.delete(id);
        continue;
      }
      const before = this.rows.get(id);
      this.rows.set(id, Array.from({ length: this.fields }, (_, field) => (before?.[field] ?? 0) + (mask & (1 << field) ? data[at++]! : 0)));
    }
  }
}

type Leaf = string | number | boolean | null;

/** Every plain value inside, in the order of its keys. */
function leavesOf(value: unknown, out: Leaf[] = []): Leaf[] {
  if (typeof value === 'object' && value !== null) for (const inner of Object.values(value)) leavesOf(inner, out);
  else out.push(value as Leaf);
  return out;
}

const shorten = (_key: string, value: unknown): unknown => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);

/** The changed plain values of an object of an unchanging shape: place, value, place, value. */
export type Patch = Leaf[];

/** An object, whole the first time and whenever its shape changes, then only its changed values, to a thousandth. */
export class PatchWriter {
  private last: Leaf[] | null = null;

  write(value: object | null): object | Patch | null {
    if (value === null) {
      this.last = null;
      return null;
    }
    const plain = JSON.parse(JSON.stringify(value, shorten)) as object;
    const leaves = leavesOf(plain);
    const { last } = this;
    this.last = leaves;
    if (!last || last.length !== leaves.length) return plain;
    return leaves.flatMap((leaf, at) => (leaf === last[at] ? [] : [at, leaf]));
  }
}

export class PatchReader<T extends object> {
  private value: T | null = null;

  read(given: object | Patch | null): T | null {
    if (given === null || !Array.isArray(given)) {
      this.value = given as T | null;
      return this.value;
    }
    const changes = new Map<number, Leaf>();
    for (let at = 0; at < given.length; at += 2) changes.set(given[at] as number, given[at + 1]!);
    let at = 0;
    const patched = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(patched);
      if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, patched(inner)]));
      const place = at++;
      return changes.has(place) ? changes.get(place) : value;
    };
    this.value = patched(this.value) as T;
    return this.value;
  }
}
