import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readLands } from '../server/lands';
import { RowReader, RowWriter } from '../src/sim/expedition/rows';
import { createRun, stepRun } from '../src/sim/expedition/run';
import type { RunEvent } from '../src/sim/expedition/state';
import { RunReceiver, RunSender, sharedOf, SIGHT, type RunPacket } from '../src/sim/expedition/wire';
import { characterData } from '../src/sim/player';
import { landingOf } from '../src/sim/vampire';
import { createDice, roll } from '../src/sim/random';
import { Bot } from '../tools/expedition-bot';

const over = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('rows', () => {
  it('come out as they went in, whatever comes, changes and goes', () => {
    const dice = createDice(3);
    const between = (least: number, most: number): number => least + Math.floor(roll(dice) * (most - least + 1));
    const writer = new RowWriter(4);
    const reader = new RowReader(4);
    const rows = new Map<number, number[]>();
    for (let round = 0; round < 300; round++) {
      const id = between(1, 30);
      if (between(0, 3) === 0) rows.delete(id);
      else rows.set(id, [0, 0, 0, 0].map(() => (between(0, 2) === 0 ? 0 : between(-300, 300))));
      reader.read(writer.write(rows));
      expect(new Map(reader.rows)).toEqual(rows);
    }
  });

  it('cost nothing while nothing changes', () => {
    const writer = new RowWriter(2);
    const rows = new Map([[5, [0, 0]]]);
    expect(writer.write(rows)).toEqual([5, 3, 0, 0]);
    expect(writer.write(rows)).toBeUndefined();
    expect(writer.write(new Map())).toEqual([5, 0]);
  });
});

describe('a Wyprawa over the network', () => {
  const lands = [...readLands('public/').lands.values()];

  it('is the same on the page as on the server, near the player', () => {
    const run = createRun({ lands, seed: 4, nicks: ['Lomdi', 'Dadi'] });
    const bots = [new Bot(0, 40_000), new Bot(1, 40_000)];
    const seats = [0, 1].map((at) => ({ sender: new RunSender(at), receiver: new RunReceiver(at, ['Lomdi', 'Dadi']), events: [] as RunEvent[], bytes: 0, packets: 0 }));
    for (let step = 1; step <= 60 * 60; step++) {
      stepRun(run, bots.map((bot) => bot.input(run)));
      for (const player of run.players) player.hearts = player.maxHearts;
      for (const seat of seats) seat.events.push(...run.events);
      if (step % 3 !== 0) continue;
      const shared = sharedOf(run);
      seats.forEach((seat, at) => {
        const text = JSON.stringify(seat.sender.packet(run, shared, step, seat.events));
        seat.events = [];
        seat.bytes += deflateRawSync(text, { level: 3 }).length;
        seat.packets++;
        const { view, me } = seat.receiver.read(JSON.parse(text) as RunPacket);
        if (step % 30 !== 0) return;
        const own = run.players[at]!;
        expect(me!.body.x).toBeCloseTo(own.mover.body.x, 2);
        expect(Object.keys(me!)).toEqual(Object.keys(over(characterData(own))));
        const seen = run.foes.filter(({ body, warden }) => warden || (Math.abs(body.x - own.mover.body.x) <= SIGHT.x && Math.abs(body.y - own.mover.body.y) <= SIGHT.y));
        expect(view.foes.map(({ id, type, x, y, landing }) => [id, type, x, y, landing]).sort()).toEqual(seen.map((foe) => [foe.id, foe.type, Math.round(foe.body.x), Math.round(foe.body.y), landingOf(foe)]).sort());
        expect(view).toMatchObject({ land: run.land.id, completed: run.completed, chests: run.chests, mine: { brushes: own.brushes, finds: own.finds } });
        expect(view.players.map(({ state, hearts }) => [state, hearts])).toEqual(run.players.map(({ state, hearts }) => [state, hearts]));
      });
    }
    // Small enough to go in one TCP segment nearly always, even without the dictionary kept between messages.
    for (const { bytes, packets } of seats) expect(bytes / packets).toBeLessThan(500);
  });

  it('starts anew for a page that came back', () => {
    const run = createRun({ lands, seed: 4, nicks: ['Lomdi'] });
    for (let step = 0; step < 400; step++) stepRun(run, []);
    const { view } = new RunReceiver(0, ['Lomdi']).read(over(new RunSender(0).packet(run, sharedOf(run), 0, [])));
    expect(view.players[0]).toMatchObject({ nick: 'Lomdi', state: 'standing', x: Math.round(run.players[0]!.mover.body.x) });
    expect(view.chests).toHaveLength(run.chests.length);
  });
});
