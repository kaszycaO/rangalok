"""Tiny level builder for Rangalok levels (format 1).

A level is built over its old version in base/: objects of the story keep their ids and data and only move.
"""
import json, math, copy, os

HERE = os.path.dirname(os.path.abspath(__file__))
LEVELS = os.path.join(HERE, '..', '..', 'public', 'levels')

TILE = 16
SIZES = {
    'start': 16, 'finish': 32, 'checkpoint': 16, 'brush': 16, 'garlic': 16, 'onion': 16, 'easel': 16,
    'turpentine': 16, 'portal': 32, 'vampling': 14, 'vampire': 16, 'npc': 16, 'trigger': 8, 'bubble': 16,
    'decor': 16, 'book': 16, 'vampireMother': 36, 'artist': 16, 'cook': 16, 'gallerist': 16,
}
ITEMS = {'brush', 'garlic', 'onion'}
JUMP, GRAV, RUN = 345, 950, 130
HIGHEST = math.floor(JUMP ** 2 / (2 * GRAV) / TILE)


def reach_of(rise):
    return math.floor(RUN * (JUMP + math.sqrt(JUMP ** 2 - 2 * GRAV * max(rise, 0) * TILE)) / GRAV / TILE)


def xof(kind, c):
    w = SIZES[kind]
    return c * TILE + (0 if w >= 32 else 8)


class Level:
    def __init__(self, level_id, cols, rows, ground=5):
        self.path = os.path.join(LEVELS, f'{level_id}.json')
        self.base = json.load(open(os.path.join(HERE, 'base', f'{level_id}.json')))
        self.W, self.H = cols, rows
        self.G = rows - ground
        self.t = [['.'] * cols for _ in range(rows)]
        self.skin = [['.'] * cols for _ in range(rows)]
        self.back = [['.'] * cols for _ in range(rows)]
        self.old = {o['id']: o for o in self.base['main']['objects']}
        self.objs = []
        self.used = set()
        self.counter = {}

    # terrain
    def solid(self, c0, c1, r0, r1, skin=None):
        for r in range(max(r0, 0), min(r1, self.H)):
            for c in range(max(c0, 0), min(c1, self.W)):
                self.t[r][c] = '#'
                if skin:
                    self.skin[r][c] = skin

    def clear(self, c0, c1, r0=0, r1=None):
        for r in range(r0, self.H if r1 is None else r1):
            for c in range(c0, c1):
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

    def backdrop(self, c0, c1, r0, r1, letter):
        for r in range(max(r0, 0), min(r1, self.H)):
            for c in range(max(c0, 0), min(c1, self.W)):
                self.back[r][c] = letter

    def top(self, c, below=0):
        """First solid row in column c at or below row `below`."""
        for r in range(below, self.H):
            if self.t[r][c] == '#':
                return r
        return None

    # objects
    def _id(self, kind):
        n = self.counter.get(kind, 0) + 1
        while True:
            cand = f'main-{kind}-{n}'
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

    def check(self, climb_targets=()):
        full = self.graph()
        easy = self.graph(highest=2, slack=1)
        start = self.spot_of('main-start-1')
        finish = self.spot_of('main-finish-1')
        r_full = self.reached(full, start)
        r_easy = self.reached(easy, start)
        problems = []
        if finish not in r_easy:
            problems.append(f'finish {finish} not reachable with easy jumps')
        for oid in climb_targets:
            if self.spot_of(oid) not in r_full:
                problems.append(f'{oid} {self.spot_of(oid)} not reachable at all')
        # nobody gets stuck: from every reachable spot the finish can be reached (or she can fall to death)
        rev = {s: [] for s in full}
        for s, ns in full.items():
            for n in ns:
                rev[n].append(s)
        back = self.reached(rev, finish)
        stuck = sorted(s for s in r_full if s not in back)
        if stuck:
            problems.append(f'stuck spots: {stuck[:20]}')
        unreached = sorted(s for s in self.spots() if s not in r_full)
        # only left ends matter, like the game test
        unreached = [s for s in unreached if (s[0] - 1, s[1]) not in self.spots()]
        if unreached:
            problems.append(f'unreachable surfaces: {unreached[:20]}')
        return problems

    def ascii(self, c0=0, c1=None, marks=True):
        c1 = c1 or self.W
        grid = [r[:] for r in self.t]
        if marks:
            sym = {'start': 'S', 'finish': 'F', 'checkpoint': 'C', 'portal': 'P', 'vampire': 'V', 'vampling': 'v',
                   'vampireMother': 'M', 'turpentine': 't', 'easel': 'E', 'garlic': 'g', 'onion': 'o', 'brush': '*',
                   'npc': 'n', 'trigger': '!', 'cook': 'H', 'artist': 'A', 'gallerist': 'G'}
            for o in self.objs:
                s = sym.get(o['type'])
                if not s:
                    continue
                c = int(o['x'] // TILE)
                r = int((o['y'] - 1) // TILE)
                if 0 <= r < self.H and 0 <= c < self.W and grid[r][c] in '.*':
                    grid[r][c] = s
        lines = []
        ruler = ''.join(str((c // 10) % 10) if c % 10 == 0 else ' ' for c in range(c0, c1))
        lines.append(ruler)
        for r, row in enumerate(grid):
            lines.append(''.join(row[c0:c1]) + f' {r}')
        return '\n'.join(lines)
