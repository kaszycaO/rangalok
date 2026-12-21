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
    'wave': 16,
}
ITEMS = {'brush', 'garlic', 'onion'}
JUMP, GRAV, RUN = 345, 950, 130
HIGHEST = math.floor(JUMP ** 2 / (2 * GRAV) / TILE)


def reach_of(rise):
    return math.floor(RUN * (JUMP + math.sqrt(JUMP ** 2 - 2 * GRAV * max(rise, 0) * TILE)) / GRAV / TILE)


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

    def room(self, room_id, cols, rows, ground=3, name=None):
        """A hidden room, built like the main map; saved with the level. A new room needs its name."""
        if not any(a['id'] == room_id for a in self.base['hiddenRooms']):
            assert name, f'{room_id}: a new hidden room needs a name'
            self.base['hiddenRooms'].append({'id': room_id, 'name': name, 'objects': []})
        room = Room(self, room_id, cols, rows, ground)
        room.targets = []
        self.rooms.append(room)
        return room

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
        """Places an object of the old level at column c, standing on row r."""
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
        return self.add('decor', c, r, dx=dx, decorId=name, **extra)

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
        lvl['main']['terrain'] = [''.join(r) for r in self.t]
        lvl['main']['skin'] = [''.join(r) for r in self.skin]
        lvl['main']['backdrop'] = [''.join(r) for r in self.back]
        lvl['main']['objects'] = self.objs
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
        start = self.spot_of('main-start-1')
        finish = self.spot_of('main-finish-1')
        reached = self.reached(full, start)
        problems = []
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
        hostile = [o['id'] for o in self.objs if o['type'] in ('vampire', 'vampling', 'vampireMother', 'turpentine')]
        assert not hostile, f'{self.area_id}: nothing hostile in a hidden room: {hostile}'
        area = next(a for a in lvl['hiddenRooms'] if a['id'] == self.area_id)
        area['terrain'] = [''.join(r) for r in self.t]
        area['skin'] = [''.join(r) for r in self.skin]
        area['backdrop'] = [''.join(r) for r in self.back]
        area['objects'] = self.objs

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
        return problems

    def stats(self):
        kinds = {}
        for o in self.objs:
            kinds[o['type']] = kinds.get(o['type'], 0) + 1
        return f"{self.area_id} {self.W}x{self.H} brushes {kinds.get('brush', 0)} decor {kinds.get('decor', 0)}"
