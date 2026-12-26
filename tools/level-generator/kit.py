"""Tiny level builder for Rangalok levels (format 1).

A level is built over its old version in base/: objects of the story keep their ids and data and only move.
Textures are named as in the asset manifest; the builder gives them letters.
"""
import json, math, copy, os

HERE = os.path.dirname(os.path.abspath(__file__))
LEVELS = os.path.join(HERE, '..', '..', 'public', 'levels')
LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

TILE = 16
SIZES = {
    'start': 16, 'finish': 32, 'checkpoint': 16, 'brush': 16, 'garlic': 16, 'onion': 16, 'easel': 16,
    'turpentine': 16, 'portal': 32, 'vampling': 14, 'vampire': 16, 'npc': 16, 'trigger': 8, 'bubble': 16,
    'decor': 16, 'book': 16, 'vampireMother': 36, 'artist': 16, 'cook': 16, 'gallerist': 16,
    # chapter II
    'arena': 24, 'hunter': 16, 'batling': 12, 'greyBlock': 16, 'candle': 16, 'guardVampire': 16, 'specialVampire': 16,
    'waterVampire': 14, 'lightVampire': 16, 'hedgeVampire': 16, 'clerkVampire': 16, 'stop': 16, 'marcher': 16, 'hook': 16,
    'wave': 16, 'catnip': 16,
}
ITEMS = {'brush', 'garlic', 'onion'}
JUMP, GRAV, RUN = 345, 950, 130
HIGHEST = math.floor(JUMP ** 2 / (2 * GRAV) / TILE)


def reach_of(rise):
    return math.floor(RUN * (JUMP + math.sqrt(JUMP ** 2 - 2 * GRAV * max(rise, 0) * TILE)) / GRAV / TILE)


MANIFEST = os.path.join(HERE, '..', '..', 'public', 'assets', 'manifest.json')
_manifest = None


def manifest():
    global _manifest
    if _manifest is None:
        _manifest = json.load(open(MANIFEST))
    return _manifest


def decor_size(decor_id):
    """Width and height in px of a decor's frame: its decor-<id> sheet or, failing that, the sheet named by the id."""
    sheets = manifest()['spritesheets']
    sheet = sheets.get(f'decor-{decor_id}') or sheets.get(decor_id)
    if not sheet:
        return TILE, TILE
    return sheet.get('frameWidth', TILE), sheet.get('frameHeight', TILE)


def openings():
    """Textures that are holes in a wall (windows, doors): a decor must not cover them."""
    return {k for k, v in manifest()['textures'].items() if v.get('inset')}


def xof(kind, c):
    w = SIZES[kind]
    return c * TILE + (0 if w >= 32 else 8)


def fresh(level_id, name, **meta):
    """An empty level to build from scratch: no story objects to move, only what the script adds."""
    return {'formatVersion': 1, 'id': level_id, 'name': name, **meta,
            'main': {'id': 'main', 'name': name, 'objects': []}, 'hiddenRooms': [], 'textures': []}


class Level:
    def __init__(self, level_id, cols, rows, ground=5, textures=(), new=None):
        """Builds over base/<level_id>.json; for a new level pass new=dict(name=..., theme=..., ...) instead."""
        self.path = os.path.join(LEVELS, f'{level_id}.json')
        self.is_new = new is not None
        self.aligned = self.is_new  # decors placed by their left edge, see deco
        if self.is_new:
            self.base = fresh(level_id, **new)
        else:
            self.base = json.load(open(os.path.join(HERE, 'base', f'{level_id}.json')))
        self.W, self.H = cols, rows
        self.G = rows - ground
        self.t = [['.'] * cols for _ in range(rows)]
        self.skin = [['.'] * cols for _ in range(rows)]
        self.back = [['.'] * cols for _ in range(rows)]
        # the old textures keep their letters, so the hidden rooms look as before
        self.textures = list(self.base.get('textures', []))
        for name in textures:
            self.tex(name)
        self.old = {o['id']: o for o in self.base['main']['objects']}
        self.objs = []
        self.used = set()
        self.counter = {}
        self.prefix = 'main'
        self.rooms = []
        self.editing = False

    @classmethod
    def edit(cls, level_id):
        """Opens public/levels/<level_id>.json as it is now, with the editor's changes, to change it in place.

        Its terrain, Tło and objects stay; the builders below change only what they touch, `move` moves an object
        that is there, `remove` and `remove_ids` take objects away, `insert_cols` and `delete_cols` widen and narrow.
        """
        self = cls.__new__(cls)
        self.path = os.path.join(LEVELS, f'{level_id}.json')
        self.base = json.load(open(self.path))
        self.is_new, self.editing, self.aligned = False, True, True
        load_area(self, self.base['main'])
        self.textures = list(self.base.get('textures', []))
        self.old = {}
        self.counter = {}
        self.prefix = 'main'
        self.rooms = []
        self.problems_before = self.check()
        return self

    def room(self, room_id, cols, rows, ground=3, name=None):
        """A hidden room, built like the main map; saved with the level. A new room needs its name."""
        if not any(a['id'] == room_id for a in self.base['hiddenRooms']):
            assert name, f'{room_id}: a new hidden room needs a name'
            self.base['hiddenRooms'].append({'id': room_id, 'name': name, 'objects': []})
        room = Room(self, room_id, cols, rows, ground)
        room.targets = []

        self.rooms.append(room)
        return room

    def open_room(self, room_id):
        """In edit mode: an existing hidden room as it is now, to change it in place."""
        area = next(a for a in self.base['hiddenRooms'] if a['id'] == room_id)
        room = Room.__new__(Room)
        room.level, room.base, room.area_id, room.prefix = self, self.base, room_id, room_id
        load_area(room, area)
        room.textures = self.textures
        room.old, room.counter, room.rooms, room.targets, room.editing, room.aligned = {}, {}, [], [], True, True
        self.rooms.append(room)
        return room

    # edit mode: whole columns and objects already there
    def insert_cols(self, at, n, copy_from=None):
        """Inserts n columns before column `at`; they copy column `copy_from` (default at-1), so the ground goes on.
        Everything from `at` on moves right, landing points of vampires too."""
        src = at - 1 if copy_from is None else copy_from
        for grid in (self.t, self.skin, self.back):
            for row in grid:
                row[at:at] = [row[src]] * n
        self.W += n
        self._shift(at * TILE, n * TILE)
        self.col_map[at:at] = [None] * n
        self.ops.append(f'inserted {n} columns at {at}')

    def delete_cols(self, c0, c1):
        """Takes away columns c0..c1-1 with the objects standing in them; what is right of them moves left."""
        gone = self.remove(c0, c1)
        for grid in (self.t, self.skin, self.back):
            for row in grid:
                del row[c0:c1]
        self.W -= c1 - c0
        self._shift(c1 * TILE, -(c1 - c0) * TILE)
        self.ops.append(f'deleted columns {c0}-{c1 - 1} (as they were then)')
        del self.col_map[c0:c1]
        return gone

    def _shift(self, from_x, dx):
        for o in self.objs:
            if o['x'] >= from_x:
                o['x'] += dx
            for p in o.get('landingPoints', []):
                if p['x'] >= from_x:
                    p['x'] += dx

    def remove(self, c0, c1, types=None, r0=0, r1=None):
        """Takes away the objects in columns c0..c1-1 (and rows r0..r1-1), only of these types if given."""
        r1 = self.H if r1 is None else r1
        keep, gone = [], []
        for o in self.objs:
            c, r = int(o['x'] // TILE), int((o['y'] - 1) // TILE)
            hit = c0 <= c < c1 and r0 <= r < r1 and (types is None or o['type'] in types)
            (gone if hit else keep).append(o)
        self.objs = keep
        return [o['id'] for o in gone]

    def remove_ids(self, *ids):
        missing = [i for i in ids if not any(o['id'] == i for o in self.objs)]
        assert not missing, f'no such objects: {missing}'
        self.objs = [o for o in self.objs if o['id'] not in ids]

    def find(self, **match):
        """Objects with these fields, e.g. find(type='npc', characterId='ruti')."""
        return [o for o in self.objs if all(o.get(k) == v for k, v in match.items())]

    def changes(self):
        """What edit mode changed against the file as it was opened: columns, terrain and objects.
        Objects only carried along by inserted or deleted columns do not count as moved."""
        before = self.before
        out = list(self.ops)
        rows = [''.join(r) for r in self.t]
        cols = [c for c, o in enumerate(self.col_map) if o is not None
                and any(rows[r][c] != before['terrain'][r][o] for r in range(self.H))]
        if cols:
            spans, a = [], cols[0]
            for x, y in zip(cols, cols[1:] + [None]):
                if y != x + 1:
                    spans.append(f'{a}-{x}' if a != x else str(a))
                    a = y
            out.append('terrain changed in columns ' + ', '.join(spans))
        old = {o['id']: o for o in before['objects']}
        new = {o['id']: o for o in self.objs}
        carried = lambda x: x + TILE * self._carry(int(x // TILE))
        added = [i for i in new if i not in old]
        gone = [i for i in old if i not in new]
        moved = [i for i in new if i in old and (new[i]['x'], new[i]['y']) != (carried(old[i]['x']), old[i]['y'])]
        rest = lambda o: {k: v for k, v in o.items() if k not in ('x', 'y', 'landingPoints')}
        changed = [i for i in new if i in old and i not in moved and rest(new[i]) != rest(old[i])]
        for label, ids in (('added', added), ('removed', gone), ('moved', moved), ('changed', changed)):
            if ids:
                out.append(f'{label} {len(ids)}: {", ".join(ids[:12])}{" …" if len(ids) > 12 else ""}')
        return out

    def _carry(self, col):
        """How many columns an old column `col` was carried to the right (negative: to the left)."""
        for now, was in enumerate(self.col_map):
            if was is not None and was >= col:
                return now - was
        return self.W - len(self.before['terrain'][0])

    def tex(self, name):
        if name is None:
            return None
        if name not in self.textures:
            self.textures.append(name)
        return LETTERS[self.textures.index(name)]

    # terrain
    def solid(self, c0, c1, r0, r1, skin=None):
        letter = self.tex(skin)
        for r in range(max(r0, 0), min(r1, self.H)):
            for c in range(max(c0, 0), min(c1, self.W)):
                self.t[r][c] = '#'
                self.skin[r][c] = letter or '.'

    def paint(self, c0, c1, r0, r1, skin):
        """Changes the skin of terrain already there."""
        letter = self.tex(skin)
        for r in range(max(r0, 0), min(r1, self.H)):
            for c in range(max(c0, 0), min(c1, self.W)):
                if self.t[r][c] == '#':
                    self.skin[r][c] = letter

    def clear(self, c0, c1, r0=0, r1=None):
        for r in range(max(r0, 0), self.H if r1 is None else min(r1, self.H)):
            for c in range(max(c0, 0), min(c1, self.W)):
                self.t[r][c] = '.'
                self.skin[r][c] = '.'

    def ground(self, c0, c1, top=None, skin=None):
        self.solid(c0, c1, self.G if top is None else top, self.H, skin)

    def hole(self, c0, c1, water=None):
        self.clear(c0, c1)
        if water:
            self.backdrop(c0, c1, self.G, self.H, water)

    def plat(self, c, r, w, skin=None):
        self.solid(c, c + w, r, r + 1, skin)

    def backdrop(self, c0, c1, r0, r1, name):
        letter = self.tex(name) if name else '.'
        for r in range(max(r0, 0), min(r1, self.H)):
            for c in range(max(c0, 0), min(c1, self.W)):
                self.back[r][c] = letter

    # pieces of scenery
    def house(self, c0, w, top, wall, roof=None, window='window', door=None, base=None, step=4, first=1):
        """A building painted behind: wall, a roof one tile wider on each side, rows of 2x2 windows, a door."""
        base = self.G if base is None else base
        self.backdrop(c0, c0 + w, top, base, wall)
        if roof:
            self.backdrop(c0 - 1, c0 + w + 1, top - 1, top, roof)
        if window:
            for r in range(top + first, base - 3, step):
                for c in range(c0 + 1, c0 + w - 2, 4):
                    self.backdrop(c, c + 2, r, r + 2, window)
        if door:
            d = c0 + w // 2 - 1
            self.backdrop(d, d + 2, base - 3, base, door)

    def block(self, c0, w, top, wall, roof=None, window=None, base=None):
        """A building to stand on: solid from its roof down to `base`."""
        base = self.G if base is None else base
        self.solid(c0, c0 + w, top, base, wall)
        if roof:
            self.paint(c0, c0 + w, top, top + 1, roof)
        if window:
            for r in range(top + 2, base - 2, 4):
                for c in range(c0 + 1, c0 + w - 2, 4):
                    self.paint(c, c + 2, r, r + 2, window)

    def trench(self, c0, c1, floor_skin=None, back=None):
        """A sunken floor below the road. Whoever falls in walks back to the stairs at its left end."""
        floor = self.H - 1
        self.clear(c0, c1, self.G, floor)
        self.solid(c0, c1, floor, self.H, floor_skin)
        self.solid(c0, c0 + 2, floor - 2, floor, floor_skin)  # the way back up, at the start
        if back:
            self.backdrop(c0 + 2, c1, self.G, floor, back)
        return floor

    # objects
    def _id(self, kind):
        n = self.counter.get(kind, 0) + 1
        while True:
            cand = f'{self.prefix}-{kind}-{n}'
            if cand not in self.old and cand not in self.used:
                break
            n += 1
        self.counter[kind] = n
        return cand

    def move(self, oid, c, r, dx=0, **extra):
        """Places an object of the old level at column c, standing on row r; in edit mode one already there."""
        if self.editing:
            o = next(o for o in self.objs if o['id'] == oid)
            o['x'] = (c * TILE + decor_size(o['decorId'])[0] // 2 if o['type'] == 'decor' else xof(o['type'], c)) + dx
            o['y'] = r * TILE - (2 if o['type'] in ITEMS else 0)
            o.update(extra)
            return o
        o = copy.deepcopy(self.old[oid])
        o['x'] = xof(o['type'], c) + dx
        o['y'] = r * TILE - (2 if o['type'] in ITEMS else 0)
        o.update(extra)
        assert oid not in self.used, oid
        self.used.add(oid)
        self.objs.append(o)
        return o

    def add(self, kind, c, r, dx=0, oid=None, **extra):
        oid = oid or self._id(kind)
        assert oid not in self.used and oid not in self.old, oid
        o = {'id': oid, 'type': kind, 'x': xof(kind, c) + dx, 'y': r * TILE - (2 if kind in ITEMS else 0)}
        o.update(extra)
        self.used.add(oid)
        self.objs.append(o)
        return o

    def deco(self, name, c, r, dx=0, **extra):
        """A decor standing on row r. In a new level and in edit mode, c is the first column it covers: a 48 px wide decor
        at c covers c, c+1, c+2 whole. (The old scripts over base/ put its middle in the middle of column c.)"""
        if not getattr(self, 'aligned', False):
            return self.add('decor', c, r, dx=dx, decorId=name, **extra)
        w, _ = decor_size(name)
        o = self.add('decor', c, r, decorId=name, **extra)
        o['x'] = c * TILE + w // 2 + dx
        return o

    def fits(self, name, c, r):
        """Whether a decor at (c, r), as deco puts it, stands whole on terrain and covers no terrain, window or door."""
        w, h = decor_size(name)
        o = {'id': '?', 'type': 'decor', 'decorId': name, 'x': c * TILE + w // 2, 'y': r * TILE}
        return not self.decor_problems([o])

    STORY_DECORS = {'half-mask', 'memory-hole', 'rangoli', 'rangoli-done', 'bechehra-point'}

    def nudge_decors(self, reach=6):
        """Moves every decor with a problem sideways, on the same row, to the nearest column where it fits.
        Story decors (half-mask, memory-hole, rangoli, conditional ones) stay. Returns what could not be fixed."""
        left_over = []
        for o in self.objs:
            if o['type'] != 'decor' or o['decorId'] in self.STORY_DECORS or 'after' in o or 'until' in o:
                continue
            if not self.decor_problems([o]):
                continue
            w, _ = decor_size(o['decorId'])
            c0 = round((o['x'] - w / 2) / TILE)
            r = o['y'] / TILE
            if r != int(r):
                left_over.append(o['id'])
                continue
            for d in sorted(range(-reach, reach + 1), key=abs):
                if 0 <= c0 + d and self.fits(o['decorId'], c0 + d, int(r)):
                    o['x'] = (c0 + d) * TILE + w // 2
                    break
            else:
                left_over.append(o['id'])
        return left_over

    def decor_problems(self, objs=None):
        """Decors that overhang the edge they stand on, sink into terrain, or cover a window or a door painted behind."""
        out = []
        holes = {LETTERS[i] for i, name in enumerate(self.textures) if name in openings()}
        for o in (self.objs if objs is None else objs):
            if o['type'] != 'decor' or o.get('image'):
                continue
            w, h = decor_size(o['decorId'])
            left, right, bottom, top = o['x'] - w / 2, o['x'] + w / 2, o['y'], o['y'] - h
            cols = range(max(int(left // TILE), 0), min(int(-(-right // TILE)), self.W))
            rows = range(max(int(top // TILE), 0), min(int(-(-bottom // TILE)), self.H))
            name = f"{o['id']} ({o['decorId']}, columns {cols.start}-{cols.stop - 1})"
            if bottom % TILE == 0 and bottom // TILE < self.H:
                under = int(bottom // TILE)
                solid = [c for c in cols if self.t[under][c] == '#']
                if solid and len(solid) < len(cols):
                    out.append(f'{name} overhangs: only columns {solid[0]}-{solid[-1]} under it are solid')
            if any(self.t[r][c] == '#' for r in rows for c in cols):
                out.append(f'{name} sinks into terrain')
            # a cell counts when the decor covers more than a quarter of it both ways
            covered = [(c, r) for c in cols for r in rows if self.back[r][c] in holes
                       and min(right, (c + 1) * TILE) - max(left, c * TILE) > TILE / 4
                       and min(bottom, (r + 1) * TILE) - max(top, r * TILE) > TILE / 4]
            if covered:
                out.append(f'{name} covers a window or door at {covered[0]}')
        return out

    def person(self, character, c, r, line=None, **extra):
        """A character standing about, with a line in a bubble when she comes near."""
        npc = self.add('npc', c, r, characterId=character, sceneId='', **extra)
        if line:
            self.add('bubble', c, r, characterId=character, lines=[line], **extra)
        return npc

    def vampire(self, c, r, spots, oid=None):
        pts = [{'x': xof('vampire', sc), 'y': sr * TILE} for sc, sr in spots]
        if oid:
            return self.move(oid, c, r, landingPoints=pts)
        return self.add('vampire', c, r, landingPoints=pts)

    def brushes(self, c0, r, n, step=1, lift=0):
        """A row of n brushes from column c0, floating `lift` px above the surface row r."""
        for i in range(n):
            o = self.add('brush', c0 + i * step, r)
            o['y'] -= lift

    def arc(self, c0, r, n, height=2):
        """Brushes over a jump: an arc of n brushes."""
        for i in range(n):
            t = i / max(n - 1, 1)
            o = self.add('brush', c0 + i, r)
            o['y'] -= round(math.sin(t * math.pi) * height * TILE) + 6

    # output
    def save(self, check_all_old=True):
        missing = [i for i in self.old if i not in self.used and self.old[i]['type'] != 'brush']
        if check_all_old:
            assert not missing, f'not placed: {missing}'
        lvl = copy.deepcopy(self.base)
        write_area(self, lvl['main'])
        if self.textures or not self.editing or 'textures' in lvl:
            lvl['textures'] = self.textures
        for room in self.rooms:
            room.save_into(lvl, check_all_old)
        with open(self.path, 'w') as f:
            json.dump(lvl, f, ensure_ascii=False, indent=2)
            f.write('\n')
        return lvl

    # checks
    def spots(self):
        out = set()
        for r in range(2, self.H):
            for c in range(self.W):
                if self.t[r][c] == '#' and self.t[r - 1][c] == '.' and self.t[r - 2][c] == '.':
                    out.add((c, r))
        return out

    def _clear_between(self, a, b):
        (c, r), (c2, r2) = a, b
        lo, hi = min(r, r2), max(r, r2)
        for cc in range(min(c, c2) + 1, max(c, c2)):
            for rr in range(max(lo - 2, 0), hi):
                if self.t[rr][cc] == '#':
                    return False
        return True

    def graph(self, highest=HIGHEST, slack=0):
        spots = self.spots()
        by_row = {}
        for s in spots:
            by_row.setdefault(s[1], []).append(s)
        edges = {s: [] for s in spots}
        for s in spots:
            c, r = s
            for r2 in range(max(r - highest, 0), self.H):
                for s2 in by_row.get(r2, []):
                    if s2 == s:
                        continue
                    c2 = s2[0]
                    reach = reach_of(r - r2) - slack
                    if abs(c2 - c) - 1 > reach:
                        continue
                    if r2 > r and abs(c2 - c) - 1 > reach + (r2 - r):  # falling goes farther, roughly
                        continue
                    if abs(c2 - c) > 1 and not self._clear_between(s, s2):
                        continue
                    edges[s].append(s2)
        return edges

    def reached(self, edges, start):
        seen = {start}
        todo = [start]
        while todo:
            s = todo.pop()
            for n in edges[s]:
                if n not in seen:
                    seen.add(n)
                    todo.append(n)
        return seen

    def spot_of(self, oid):
        o = next(o for o in self.objs if o['id'] == oid)
        y = o['y'] + (2 if o['type'] in ITEMS else 0)
        return (int(o['x'] // TILE), int(y // TILE))

    def check(self, targets=()):
        """Problems: the finish or a target out of reach, places where she gets stuck, surfaces nobody reaches."""
        full = self.graph()
        ends = {k: next((o['id'] for o in self.objs if o['type'] == k), None) for k in ('start', 'finish')}
        if not ends['start']:
            return ['no start']
        start = self.spot_of(ends['start'])
        reached = self.reached(full, start)
        problems = []
        # a boss level has no finish: then everything reached must lead back to the start
        finish = self.spot_of(ends['finish']) if ends['finish'] else start
        if finish not in reached:
            problems.append(f'finish {finish} out of reach')
        for oid in targets:
            if self.spot_of(oid) not in reached:
                problems.append(f'{oid} {self.spot_of(oid)} out of reach')
        rev = {s: [] for s in full}
        for s, ns in full.items():
            for n in ns:
                rev[n].append(s)
        back = self.reached(rev, finish)
        stuck = sorted(s for s in reached if s not in back)
        if stuck:
            problems.append(f'stuck spots: {stuck[:20]}')
        spots = self.spots()
        unreached = [s for s in sorted(spots - reached) if (s[0] - 1, s[1]) not in spots]
        if unreached:
            problems.append(f'unreachable surfaces: {unreached[:20]}')
        for o in self.objs:
            if o['type'] in ('npc', 'cook', 'artist', 'gallerist', 'checkpoint', 'trigger'):
                s = (int(o['x'] // TILE), int(o['y'] // TILE))
                if s in spots and s not in reached:
                    problems.append(f'{o["id"]} stands out of reach at {s}')
        problems += [f'decor: {p}' for p in self.decor_problems()]
        return problems

    def stats(self):
        kinds = {}
        for o in self.objs:
            kinds[o['type']] = kinds.get(o['type'], 0) + 1
        built = {r.area_id: r.objs for r in self.rooms}
        room = sum(1 for a in self.base['hiddenRooms'] for o in built.get(a['id'], a['objects']) if o['type'] == 'brush')
        return f"{self.W}x{self.H} brushes {kinds.get('brush', 0)}+{room} decor {kinds.get('decor', 0)} npc {kinds.get('npc', 0)} " \
               f"checkpoints {kinds.get('checkpoint', 0)} enemies {sum(kinds.get(k, 0) for k in ('vampire', 'vampling', 'vampireMother'))}"

    def ascii(self, c0=0, c1=None, marks=True):
        c1 = c1 or self.W
        grid = [r[:] for r in self.t]
        if marks:
            sym = {'start': 'S', 'finish': 'F', 'checkpoint': 'C', 'portal': 'P', 'vampire': 'V', 'vampling': 'v',
                   'vampireMother': 'M', 'turpentine': 't', 'easel': 'E', 'garlic': 'g', 'onion': 'o', 'brush': '*',
                   'npc': 'n', 'trigger': '!', 'cook': 'H', 'artist': 'A', 'gallerist': 'G', 'decor': '~',
                   'arena': 'T', 'hunter': 'h', 'batling': 'b', 'greyBlock': '=', 'candle': 'i', 'guardVampire': 'K',
                   'specialVampire': 'X', 'lightVampire': 'L', 'hedgeVampire': 'N', 'clerkVampire': 'U', 'waterVampire': 'W',
                   'stop': 'C', 'marcher': 'm', 'hook': 'j', 'wave': 'w'}
            for o in self.objs:
                s = sym.get(o['type'])
                if not s:
                    continue
                c = int(o['x'] // TILE)
                r = int((o['y'] - 1) // TILE)
                if 0 <= r < self.H and 0 <= c < self.W and grid[r][c] in '.~*':
                    grid[r][c] = s
        lines = [''.join(str((c // 10) % 10) if c % 10 == 0 else ' ' for c in range(c0, c1))]
        for r, row in enumerate(grid):
            lines.append(''.join(row[c0:c1]) + f' {r}')
        return '\n'.join(lines)

    def portal_pair(self, room, c, r, rc, rr, oid=None):
        """A portal in this map at (c, r) and its way back in the room at (rc, rr)."""
        there = oid or f'portal-{self.base["id"]}'
        back = f'{there}-back'
        self.add('portal', c, r, oid=there, targetPortalId=back)
        room.add('portal', rc, rr, oid=back, targetPortalId=there)
        return there

    def run(self, targets=()):
        """Saves, prints the numbers and any problem; with -v also the map."""
        import sys
        if self.is_new and os.path.exists(self.path) and '--force' not in sys.argv:
            sys.exit(f'{self.path} exists; a new level is not written over it without --force')
        self.save()
        print(self.base['id'], self.stats())
        if self.editing and self.problems_before:
            print('  already in the file before the changes:', '; '.join(self.problems_before))
        for area in [self] + self.rooms:
            if getattr(area, 'editing', False):
                for line in area.changes():
                    print(' ', getattr(area, 'area_id', 'main') + ':', line)
        for p in self.check(targets):
            print('PROBLEM', p)
        for room in self.rooms:
            print(' ', room.stats())
            for p in room.check(room.targets):
                print('PROBLEM', p)
        if '-v' in sys.argv:
            for area in [self] + self.rooms:
                for a in range(0, area.W, 180):
                    print(area.ascii(a, min(a + 180, area.W)))


def load_area(area, data):
    """Fills an area (the main map or a room) with what a level file holds, for edit mode."""
    t = data['terrain']
    area.H, area.W = len(t), len(t[0])
    area.t = [list(r) for r in t]
    area.skin = [list(r) for r in data.get('skin', ['.' * area.W] * area.H)]
    area.back = [list(r) for r in data.get('backdrop', ['.' * area.W] * area.H)]
    area.objs = copy.deepcopy(data['objects'])
    area.used = {o['id'] for o in area.objs}
    area.before = copy.deepcopy({'terrain': t, 'objects': data['objects']})
    area.col_map = list(range(area.W))  # for each column now, the column it was when opened; None if inserted
    area.ops = []
    # the ground row: where most columns' solid ground, reaching the bottom, begins
    tops = {}
    for c in range(area.W):
        r = area.H
        while r > 0 and t[r - 1][c] == '#':
            r -= 1
        if r < area.H:
            tops[r] = tops.get(r, 0) + 1
    area.G = max(tops, key=tops.get) if tops else area.H - 1


def write_area(area, data):
    """Puts an area into its place in the level file. In edit mode an empty layer the file did not have stays out."""
    data['terrain'] = [''.join(r) for r in area.t]
    for key, grid in (('skin', area.skin), ('backdrop', area.back)):
        rows = [''.join(r) for r in grid]
        if getattr(area, 'editing', False) and key not in data and all(set(r) <= {'.'} for r in rows):
            continue
        data[key] = rows
    data['objects'] = area.objs


class Room(Level):
    """A hidden room: its own terrain and objects, the textures of its level. Nothing hostile lives here."""

    def __init__(self, level, room_id, cols, rows, ground=3):
        self.level = level
        self.base = level.base
        self.W, self.H = cols, rows
        self.G = rows - ground
        self.t = [['.'] * cols for _ in range(rows)]
        self.skin = [['.'] * cols for _ in range(rows)]
        self.back = [['.'] * cols for _ in range(rows)]
        self.textures = level.textures
        area = next(a for a in level.base['hiddenRooms'] if a['id'] == room_id)
        self.area_id = room_id
        self.old = {o['id']: o for o in area['objects']}
        self.objs = []
        self.used = set()
        self.counter = {}
        self.prefix = room_id
        self.rooms = []

    def pool(self, c0, c1, depth=2, water='water', floor=None):
        """Shallow water to jump over: whoever falls in wades to either side and climbs out."""
        self.clear(c0, c1, self.G, self.G + depth)
        self.backdrop(c0, c1, self.G, self.G + depth, water)
        self.paint(c0, c1, self.G + depth, self.G + depth + 1, floor or water)

    def save_into(self, lvl, check_all_old=True):
        missing = [i for i in self.old if i not in self.used and self.old[i]['type'] != 'brush']
        if check_all_old:
            assert not missing, f'{self.area_id}: not placed: {missing}'
        had = {o['id'] for o in self.before['objects']} if getattr(self, 'editing', False) else set()
        hostile = [o['id'] for o in self.objs if o['type'] in ('vampire', 'vampling', 'vampireMother', 'turpentine')
                   and o['id'] not in had]
        assert not hostile, f'{self.area_id}: nothing hostile in a hidden room: {hostile}'
        area = next(a for a in lvl['hiddenRooms'] if a['id'] == self.area_id)
        write_area(self, area)

    def check(self, targets=()):
        """From the portal everything is reachable, and from everywhere the way back to it."""
        full = self.graph()
        portal = next(o['id'] for o in self.objs if o['type'] == 'portal')
        home = self.spot_of(portal)
        reached = self.reached(full, home)
        problems = []
        for oid in targets:
            if self.spot_of(oid) not in reached:
                problems.append(f'{self.area_id}: {oid} {self.spot_of(oid)} out of reach')
        rev = {s: [] for s in full}
        for a, ns in full.items():
            for n in ns:
                rev[n].append(a)
        back = self.reached(rev, home)
        stuck = sorted(x for x in reached if x not in back)
        if stuck:
            problems.append(f'{self.area_id}: stuck spots: {stuck[:20]}')
        unreached = [x for x in sorted(self.spots() - reached) if (x[0] - 1, x[1]) not in self.spots()]
        if unreached:
            problems.append(f'{self.area_id}: unreachable surfaces: {unreached[:20]}')
        problems += [f'{self.area_id}: decor: {p}' for p in self.decor_problems()]
        return problems

    def stats(self):
        kinds = {}
        for o in self.objs:
            kinds[o['type']] = kinds.get(o['type'], 0) + 1
        return f"{self.area_id} {self.W}x{self.H} brushes {kinds.get('brush', 0)} decor {kinds.get('decor', 0)}"
