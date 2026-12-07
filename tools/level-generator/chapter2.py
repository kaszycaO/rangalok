"""Drafts of the levels of the second chapter (format 1): terrain, story and enemies in their places.

A draft is a start for the editor, not a finished level: it does not overwrite a level that exists, unless --force.
Run: python3 tools/level-generator/chapter2.py [--force] [level-id ...]
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
LEVELS = os.path.join(HERE, '..', '..', 'public', 'levels')
TILE = 16
WIDE = {'finish', 'portal'}


class Area:
    def __init__(self, area_id, name, rows, ground=4):
        self.id, self.name, self.rows, self.ground = area_id, name, rows, ground
        self.heights = []  # ground tiles of each column; 0 is a hole
        self.platforms = []  # (column, row from the top, length)
        self.objects = []
        self.count = {}

    # ---- terrain ----
    def flat(self, n, height=None):
        h = self.ground if height is None else height
        start = len(self.heights)
        self.heights += [h] * n
        return start

    def gap(self, n):
        return self.flat(n, 0)

    def steps(self, *heights, each=4):
        start = len(self.heights)
        for h in heights:
            self.flat(each, h)
        return start

    def shelf(self, col, above, length):
        """A floating platform `above` tiles over the ground at `col`."""
        row = self.rows - self.heights[col] - above
        self.platforms.append((col, row, length))
        return row

    @property
    def cols(self):
        return len(self.heights)

    def terrain(self):
        grid = [['.'] * self.cols for _ in range(self.rows)]
        for c, h in enumerate(self.heights):
            for r in range(self.rows - h, self.rows):
                grid[r][c] = '#'
        for c, r, n in self.platforms:
            for i in range(n):
                grid[r][c + i] = '#'
        return [''.join(row) for row in grid]

    # ---- objects ----
    def floor(self, col):
        return (self.rows - self.heights[col]) * TILE

    def put(self, kind, col, row=None, **data):
        self.count[kind] = self.count.get(kind, 0) + 1
        object_id = data.pop('id', None) or f'{self.id}-{kind}-{self.count[kind]}'
        x = col * TILE + (0 if kind in WIDE else 8)
        # Where the ground is, once the whole terrain is built.
        self.objects.append({'id': object_id, 'type': kind, 'x': x, '_at': (col, row), **data})
        return object_id

    def items(self, kind, col, n, above=1):
        for i in range(n):
            self.put(kind, col + i, -above)

    def npc(self, col, character, scene='', **conditions):
        return self.put('npc', col, characterId=character, sceneId=scene, **conditions)

    def trigger(self, col, scene, **conditions):
        return self.put('trigger', col, sceneId=scene, **conditions)

    def say(self, col, character, *lines, **conditions):
        return self.put('bubble', col, characterId=character, lines=list(lines), **conditions)

    def vampire(self, col, land):
        return self.put('vampire', col, landingPoints=[{'x': land * TILE + 8, '_at': (land, None)}])

    def place(self, item):
        """y of the ground at its column; a negative row counts tiles above the ground."""
        col, row = item.pop('_at')
        item['y'] = self.floor(col) + row * TILE if row is not None and row < 0 else row * TILE if row is not None else self.floor(col)
        for point in item.get('landingPoints', []):
            self.place(point)
        return item

    def json(self):
        objects = [self.place(dict(item, landingPoints=[dict(p) for p in item['landingPoints']]) if 'landingPoints' in item else dict(item)) for item in self.objects]
        return {'id': self.id, 'name': self.name, 'terrain': self.terrain(), 'objects': objects}


def room_with_book(level_id, name, book, portal_id):
    room = Area(f'{level_id}-room', name, 12, 3)
    # Walls up to the ceiling: nothing to stand on up there.
    room.flat(4, room.rows)
    room.flat(24)
    room.flat(4, room.rows)
    back = room.put('portal', 6, id=f'portal-{level_id}-back', targetPortalId=portal_id)
    room.put('book', 24, bookId=book)
    room.items('brush', 12, 6, 2)
    room.put('garlic', 20, -1)
    return room, back


def vault(area, col, kind='brush', n=3):
    """A grey-block vault on the ground: a roof three tiles up, walls two blocks high; only the dash opens it.
    Lomdi has the dash in every level of this chapter (the red is hers after chapter I)."""
    area.shelf(col, 3, n + 2)
    for wall in (col, col + n + 1):
        for row in (None, -1):
            area.put('greyBlock', wall, row)
    for i in range(n):
        area.put(kind, col + 1 + i)


def high_shelf(area, col, kind='onion', n=3):
    """A shelf five tiles up: one jump rises under four, with Podskok radości (after chapter II) almost seven.
    No brushes on it: the brush lamp must not wait for a replay. Keep it 8+ tiles from anything three tiles high
    (a vault roof, a step): from there a jump and the dash could reach it."""
    area.shelf(col, 5, n)
    area.put(kind, col + n // 2, -6)


def arena(area, col, hits, attacks, intro, flee, after, masked=True, pace=None, width=24):
    data = {'characterId': 'trytytka', 'width': width, 'hits': hits, 'attacks': attacks, 'masked': masked,
            'introScene': intro, 'fleeScene': flee, 'afterScene': after}
    if pace:
        data['pace'] = pace
    return area.put('arena', col, **data)


def level(level_id, name, theme, main, rooms=(), **extra):
    return {'formatVersion': 1, 'id': level_id, 'name': name, 'theme': theme, 'heroineColor': 4, **extra,
            'main': main.json(), 'hiddenRooms': [room.json() for room in rooms]}


# ---- Prolog, część 1: Holi w Sali Tronowej, potem cięcie do Krakowa ----
def sala_holi():
    a = Area('main', 'Sala Tronowa', 15, 3)
    a.flat(40)
    a.put('start', 3)
    a.npc(10, 'dadi')
    a.npc(14, 'chotu')
    a.npc(18, 'director', after='B-07')
    # The scene ends the level: "W tym samym czasie. Kraków."
    a.trigger(6, 'R2-P-01a', after='B-07')
    a.trigger(6, 'R2-P-01b', until='B-07')
    return level('sala-holi', 'Holi trwa', 'tron', a, prologue=True, sari=True, textures=['cloth-red'])


# ---- Prolog, część 3: powrót na Holi, drzwi galerii ----
def sala_holi_powrot():
    a = Area('main', 'Sala Tronowa', 15, 3)
    a.flat(40)
    a.put('start', 3)
    a.trigger(6, 'R2-1-01')
    a.npc(12, 'dadi')
    a.npc(16, 'chotu')
    a.npc(20, 'director', after='B-07')
    # The doors of the gallery: Poziom 1 begins behind them.
    a.put('finish', 34)
    return level('sala-holi-powrot', 'Drzwi w ścianie', 'tron', a, prologue=True, sari=True, textures=['cloth-red'])


# ---- Prolog, część 2: Plac Nowy, Trytytka ----
def plac_nowy():
    a = Area('main', 'Plac Nowy', 16)
    a.flat(200)
    a.put('start', 3)
    a.npc(24, 'vendor')
    a.trigger(20, 'R2-P-02')
    a.say(48, 'trytytka', 'Zapiekanka z pieczarkami. I z czosnkiem. Jak zawsze.', until='R2-P-03')
    a.trigger(80, 'R2-P-03')
    a.trigger(125, 'R2-P-04')
    a.npc(178, 'izabela', after='R2-P-04')
    a.trigger(172, 'R2-P-05')
    return level('plac-nowy', 'Plac Nowy', 'krakow', a, prologue=True, player='trytytka')


# ---- Poziom 1: Wystawa „Dybuk” ----
def galeria():
    a = Area('main', 'Galeria', 18)
    a.flat(30)
    a.put('start', 3)
    a.npc(14, 'dadi', 'R2-1-02')
    a.items('brush', 18, 4)
    vault(a, 24)
    a.flat(10)
    a.gap(3)
    a.steps(5, 6, 7)
    a.flat(16)
    a.npc(52, 'ruti', 'R2-1-03')
    a.put('batling', 60, -5)
    a.put('vampling', 66)
    a.shelf(58, 3, 5)
    a.items('brush', 58, 5, 4)
    a.gap(4)
    a.flat(20)
    a.put('hunter', 76)
    high_shelf(a, 78)
    a.vampire(84, 80)
    a.put('garlic', 74, -2)
    a.put('checkpoint', 90)
    a.flat(10)
    a.npc(96, 'pianisty', 'R2-1-04', until='R2-1-04')
    a.npc(96, 'pianisty', 'R2-1-05', after='R2-1-04')
    a.put('portal', 100, targetPortalId='portal-galeria-back', id='portal-galeria')
    a.gap(3)
    a.flat(6)
    a.put('checkpoint', 109)
    a.flat(26)
    arena(a, 122, 3, ['scream', 'brushes'], 'R2-1-06', 'R2-1-07', 'R2-1-08')
    a.npc(132, 'trytytka', 'R2-1-08', after='R2-1-07')
    a.flat(8)
    vault(a, 140, 'garlic', 1)
    a.steps(5, 6, 5)
    a.put('batling', 145, -5)
    a.put('batling', 152, -4)
    a.flat(20)
    a.put('hunter', 160)
    a.put('vampling', 166)
    a.put('vampling', 170)
    a.put('checkpoint', 173)
    a.flat(16)
    a.trigger(180, 'R2-1-09')
    a.npc(182, 'dadi')
    high_shelf(a, 185)
    a.put('finish', 190)
    room, back = room_with_book('galeria', 'Magazyn wystawy', 'book-dybuk', 'portal-galeria')
    return level('galeria', 'Wystawa „Dybuk”', 'rangmahal', a, [room], tutorials=True)


# ---- Poziom 2: Przenosiny: Pochód od Przystanku do Przystanku, potem dziedziniec nowego budynku ----
PROCESSION = {'choice': 'procession-start', 'ahead': 'ahead', 'scene': 'R2-2-02', 'time': 30, 'wreaths': 2, 'ward': 25}


def wave(area, col, enemy, count, delay, every, above=0):
    return area.put('wave', col, -above if above else None, enemy=enemy, count=count, delay=delay, every=every)


def przenosiny():
    a = Area('main', 'Przenosiny', 18)
    a.flat(26)
    a.put('start', 3)
    a.trigger(6, 'R2-2-01')
    a.npc(9, 'izabela', until='R2-2-01')
    a.trigger(11, 'R2-2-02')
    # The procession: residents, and three no vampire touches.
    for col in (14, 16, 17, 19, 20):
        a.put('marcher', col)
    a.put('marcher', 15, characterId='pianisty', untargetable=True)
    a.put('marcher', 18, characterId='piedmont', untargetable=True)
    a.put('marcher', 13, characterId='bechehra', untargetable=True)
    a.put('marcher', 21)
    a.put('stop', 23, id='przenosiny-stop-1')
    a.flat(14)
    a.put('hook', 31)
    wave(a, 37, 'guardVampire', 1, 4, 1)
    a.gap(3)
    a.flat(18)
    a.put('hook', 47)
    wave(a, 45, 'vampling', 3, 6, 3)
    wave(a, 55, 'batling', 2, 10, 4, above=4)
    a.put('hunter', 50)
    high_shelf(a, 52)
    a.trigger(58, 'R2-2-04')
    a.flat(6)
    a.put('stop', 62, id='przenosiny-stop-2', wreaths=3)
    a.put('portal', 65, targetPortalId='portal-przenosiny-back', id='portal-przenosiny')
    a.steps(5, 6, 7, 6)
    a.items('brush', 68, 6, 2)
    a.put('hook', 75)
    a.flat(10)
    a.put('hook', 86)
    wave(a, 88, 'vampling', 3, 3, 3)
    wave(a, 91, 'specialVampire', 2, 12, 6)
    a.flat(10)
    a.put('stop', 100, id='przenosiny-stop-3', time=0)
    a.flat(26)
    arena(a, 116, 4, ['scream', 'brushes', 'shield'], 'R2-2-03', 'R2-2-05', 'R2-2-06')
    a.npc(126, 'trytytka', 'R2-2-06', after='R2-2-05')
    a.gap(3)
    a.flat(24)
    a.put('checkpoint', 134)
    high_shelf(a, 137)
    a.put('guardVampire', 142)
    a.put('vampling', 145)
    a.vampire(150, 146)
    vault(a, 152)
    a.flat(16)
    a.npc(162, 'dadi', 'R2-2-07', after='book-dadi')
    a.npc(162, 'dadi', 'R2-2-08', until='book-dadi')
    a.put('finish', 168)
    room, back = room_with_book('przenosiny', 'Wóz z obrazami', 'book-move', 'portal-przenosiny')
    return level('przenosiny', 'Przenosiny', 'bazar', a, [room], tutorials=True, procession=PROCESSION)


# ---- Poziom 3: Wspólnota (noc, świece) ----
def wspolnota():
    a = Area('main', 'Wspólnota', 18)
    a.flat(24)
    a.put('start', 3)
    a.trigger(6, 'R2-3-01')
    a.npc(14, 'priest', 'R2-3-02')
    a.put('candle', 18)
    a.flat(12)
    a.vampire(30, 26)
    a.put('candle', 33)
    a.gap(3)
    a.flat(20)
    a.put('specialVampire', 48)
    a.put('candle', 44)
    high_shelf(a, 41)
    a.put('batling', 52, -5)
    a.put('candle', 56)
    a.put('checkpoint', 58)
    a.npc(62, 'ruti', 'R2-3-03')
    a.npc(64, 'priest')
    a.flat(8)
    a.put('portal', 68, targetPortalId='portal-wspolnota-back', id='portal-wspolnota')
    a.steps(5, 6, 7)
    a.put('candle', 76)
    a.flat(10)
    a.put('checkpoint', 85)
    a.flat(26)
    arena(a, 100, 4, ['scream', 'brushes', 'shield', 'burst'], 'R2-3-04', 'R2-3-05', 'R2-3-06')
    a.npc(110, 'trytytka', 'R2-3-06', after='R2-3-05')
    a.put('candle', 92)
    a.put('candle', 108)
    a.flat(10)
    vault(a, 117)
    a.gap(4)
    a.flat(24)
    a.put('specialVampire', 132)
    a.put('batling', 136, -5)
    high_shelf(a, 133)
    a.put('candle', 131)
    a.put('candle', 140)
    a.put('checkpoint', 144)
    vault(a, 146, 'garlic', 1)
    a.flat(14)
    a.put('candle', 152)
    a.put('finish', 158)
    room, back = room_with_book('wspolnota', 'Zakrystia', 'book-rule', 'portal-wspolnota')
    return level('wspolnota', 'Wspólnota', 'ghaty', a, [room], tutorials=True, night=True)


# ---- Poziom 4: Plener w Lipnicy ----
def lipnica():
    a = Area('main', 'Lipnica', 18)
    a.flat(26)
    a.put('start', 3)
    a.trigger(6, 'R2-4-01')
    a.npc(10, 'piedmont')
    a.npc(18, 'mayor', 'R2-4-02')
    vault(a, 20)
    a.flat(10)
    a.put('guardVampire', 30)
    a.put('specialVampire', 34)
    a.gap(3)
    a.steps(5, 6, 7, 6)
    a.put('batling', 44, -5)
    a.flat(14)
    a.put('hunter', 58)
    a.vampire(62, 56)
    high_shelf(a, 63)
    a.put('checkpoint', 66)
    a.trigger(68, 'R2-4-03')
    a.put('portal', 70, targetPortalId='portal-lipnica-back', id='portal-lipnica')
    a.flat(8)
    a.put('checkpoint', 78)
    a.flat(26)
    arena(a, 92, 5, ['scream', 'brushes', 'shield', 'burst'], 'R2-4-04', 'R2-4-05', 'R2-4-06', pace=1.3)
    a.npc(102, 'trytytka', 'R2-4-06', after='R2-4-05')
    a.flat(10)
    vault(a, 108, 'garlic', 1)
    a.gap(3)
    a.flat(24)
    a.put('guardVampire', 122)
    a.put('specialVampire', 128)
    a.put('batling', 126, -5)
    high_shelf(a, 130)
    a.put('checkpoint', 134)
    a.flat(14)
    a.put('finish', 144)
    room, back = room_with_book('lipnica', 'Pracownia pod lipą', 'book-guests', 'portal-lipnica')
    return level('lipnica', 'Plener w Lipnicy', 'ogrody', a, [room], tutorials=True)


# ---- Boss: Restauracja ----
def restauracja():
    a = Area('main', 'Restauracja', 15, 3)
    a.flat(50)
    a.put('start', 3)
    a.items('brush', 6, 3)
    a.put('checkpoint', 8)
    a.npc(14, 'ruti', after='R2-B-01')
    a.npc(17, 'bechehra')
    a.trigger(12, 'R2-B-01')
    a.put('garlic', 20, -1)
    a.put('checkpoint', 24, id='restauracja-phase')
    a.put('boss', 44, checkpointId='restauracja-phase')
    return level('restauracja', 'Restauracja', 'tron', a)


# ---- Epilog: Podskok radości, po rozdziale ----
def epilog():
    """The morning after Diwali. Dadi explains Podskok radości; the main way needs one jump, the note waits two shelves up."""
    a = Area('main', 'Poranek po Diwali', 15, 3)
    a.flat(18)
    a.put('start', 3)
    a.items('brush', 5, 3)
    a.npc(9, 'dadi', 'dadi-doubleJump')
    # To try it: four tiles up is out of reach of one jump.
    a.shelf(13, 4, 3)
    a.put('garlic', 14, -5)
    a.vampire(17, 11)
    a.gap(3)
    a.steps(4, 5, 4, each=4)
    a.put('batling', 26, -5)
    a.flat(22)
    a.put('checkpoint', 35)
    a.items('brush', 38, 3)
    # Sovereign's last note: a shelf five tiles up, then five more.
    high_shelf(a, 42)
    a.shelf(47, 10, 3)
    a.put('book', 48, -10, bookId='book-sovereign')
    a.vampire(44, 40)
    a.flat(16)
    a.put('batling', 58, -5)
    a.trigger(62, 'R2-E-01')
    a.put('finish', 66)
    return level('epilog', 'Poranek po Diwali', 'bazar', a, tutorials=True)


DRAFTS = {'sala-holi': sala_holi, 'plac-nowy': plac_nowy, 'sala-holi-powrot': sala_holi_powrot, 'galeria': galeria, 'przenosiny': przenosiny, 'wspolnota': wspolnota,
          'lipnica': lipnica, 'restauracja': restauracja, 'epilog': epilog}


def main(args):
    force = '--force' in args
    wanted = [arg for arg in args if not arg.startswith('--')] or list(DRAFTS)
    for level_id in wanted:
        path = os.path.join(LEVELS, f'{level_id}.json')
        if os.path.exists(path) and not force:
            print(f'{level_id}: już jest, pomijam (--force nadpisze).')
            continue
        draft = DRAFTS[level_id]()
        with open(path, 'w', encoding='utf-8') as file:
            json.dump(draft, file, ensure_ascii=False, indent=2)
            file.write('\n')
        print(f'{level_id}: zapisany.')


if __name__ == '__main__':
    main(sys.argv[1:])
