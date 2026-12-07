"""Galeria: the exhibition "Dybuk". Marble halls, plinths over the stairwell, scaffolds of an exhibition being hung."""
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('galeria', 512, 24)
G = L.G  # 19
MARBLE, PINK, BLUE, YELLOW = 'wall-marble', 'wall-plaster-pink', 'wall-plaster-blue', 'wall-plaster-yellow'
RED, TEAL, PURPLE = 'cloth-red', 'cloth-teal', 'cloth-purple'
PLANK, LIT, OPEN, DOOR, CELLAR = 'planks', 'window-lit', 'opening', 'door', 'wall-cellar'


def hall(c0, c1, top, wall, frieze=RED, arches=0):
    """A room of the gallery behind: a wall up to `top`, a frieze of cloth over it, doorways every `arches` columns."""
    L.backdrop(c0, c1, top, G, wall)
    L.backdrop(c0, c1, top - 1, top, frieze)
    if arches:
        for c in range(c0 + 2, c1 - 2, arches):
            L.backdrop(c, c + 2, G - 4, G, OPEN)


def plinth(c, top, w=2, skin=MARBLE):
    """A plinth for a sculpture: on the floor, or over a hole a pillar down to the bottom."""
    for x in range(c, c + w):
        L.solid(x, x + 1, top, G if L.t[G][x] == '#' else L.H, skin)


def walk(c, r, w, skin=PLANK):
    L.plat(c, r, w, skin)


def hang(name, cols, r):
    """Pictures on the wall, their bottom on row r."""
    for c in cols:
        L.deco(name, c, r)


def decor(items):
    for name, c, r in items:
        L.deco(name, c, r)


def vault(c, ids, inside, r=G):
    """A grey-block vault: a roof three tiles up, walls two blocks high; only the dash opens it."""
    n = len(inside)
    L.plat(c, r - 3, n + 2, MARBLE)
    walls = iter(ids)
    for wall in (c, c + n + 1):
        L.move(next(walls), wall, r)
        L.move(next(walls), wall, r - 1)
    for i, oid in enumerate(inside):
        L.move(oid, c + 1 + i, r)


def high_shelf(c, oid, n=3):
    """An onion five tiles up: out of one jump's reach, for Podskok radości. Nothing high within eight tiles."""
    L.plat(c, G - 5, n, MARBLE)
    L.move(oid, c + n // 2, G - 5)


L.ground(0, L.W)

# --- 1. the foyer: tickets, the poster of the exhibition, Dadi --------------------------------------------
hall(0, 46, 8, MARBLE, RED, arches=10)
L.backdrop(0, 2, 2, G, CELLAR)                               # the wall of the building
L.move('main-start-1', 4, G)
L.move('main-npc-1', 13, G)
decor([('banner', 2, G), ('poster', 8, G), ('desk', 17, G), ('papers', 17, G - 2), ('lamp', 21, G), ('urn', 24, G),
       ('statue', 43, G), ('curtain', 45, G)])
hang('painting', [10, 27, 41], G - 4)
# the first plinths: a jump to each
plinth(26, G - 2)
plinth(30, G - 3)
L.move('main-brush-1', 26, G - 2)
L.move('main-brush-2', 27, G - 2)
L.move('main-brush-3', 30, G - 3)
L.move('main-brush-4', 31, G - 3)
vault(34, ['main-greyBlock-1', 'main-greyBlock-2', 'main-greyBlock-3', 'main-greyBlock-4'],
      ['main-brush-5', 'main-brush-6', 'main-brush-7'])

# --- 2. the stairwell: plinths over the hole up to the mezzanine, Ruti on it -------------------------------
hall(46, 98, 4, BLUE, TEAL, arches=0)
L.hole(48, 96)
L.backdrop(48, 96, G, L.H, CELLAR)
for c, r, w in [(50, 17, 3), (56, 15, 3), (62, 13, 2), (67, 11, 2)]:
    plinth(c, r, w)
    L.brushes(c, r, w, lift=4)
walk(71, 9, 12, MARBLE)                                      # the mezzanine
for c in (72, 81):
    L.backdrop(c, c + 1, 10, L.H, MARBLE)                    # its columns, down into the stairwell
L.move('main-npc-2', 74, 9)
L.move('ruti-jokes', 74, 9)
L.move('main-vampling-1', 80, 9)
hang('painting', [76], 6)
decor([('bench', 77, 9), ('lantern', 71, 9), ('lantern', 82, 9)])
for c, r, w in [(86, 12, 2), (91, 15, 2)]:
    plinth(c, r, w)
    L.brushes(c, r, w, lift=4)
L.move('main-batling-1', 64, 10)
L.add('batling', 89, 11)
L.arc(83, 9, 3, height=1)
decor([('statue', 51, 17), ('urn', 57, 15), ('urn', 87, 12)])

# --- 3. Zasadzka: the hall of pots. Babka on the wall, a hunter, a vampire and the light ----------------
hall(98, 164, 6, YELLOW, RED, arches=12)
hang('pots', [102, 108, 114, 140, 146, 152], G - 6)
hang('pots', [105, 111, 143, 149], G - 9)
L.deco('painting', 128, G - 7)                               # Babka, who looks like Dadi
L.deco('painting', 125, G - 7)
L.deco('painting', 131, G - 7)
L.add('checkpoint', 98, G, oid='main-checkpoint-pots')
L.move('main-garlic-1', 101, G - 2)
plinth(101, G - 2, 1)
L.move('main-hunter-1', 104, G)
plinth(112, G - 2, 3)
plinth(136, G - 2, 3)
L.vampire(122, G, [(113, G - 2), (137, G - 2), (130, G)], oid='main-vampire-1')
L.add('vampling', 116, G)
L.add('vampling', 132, G)
L.add('lightVampire', 145, G)
L.brushes(112, G - 2, 3, lift=4)
L.brushes(136, G - 2, 3, lift=4)
L.brushes(124, G, 4, lift=4)
high_shelf(152, 'main-onion-1')
decor([('bench', 120, G), ('spotlight', 158, G), ('urn', 108, G), ('urn', 141, G)])

# --- 4. Pianisty, and the portal up on the balcony of the storeroom ---------------------------------------
hall(164, 204, 7, PINK, PURPLE, arches=0)
L.move('main-checkpoint-1', 166, G)
L.move('main-npc-3', 172, G)
L.move('main-npc-4', 172, G)
decor([('easel', 170, G), ('painting', 175, G - 4), ('bench', 177, G), ('curtain', 165, G)])
plinth(180, G - 3, 2)                                        # a Wspinaczka: falling off brings her back down
walk(185, G - 6, 2, MARBLE)
walk(190, G - 8, 10, MARBLE)                                 # the balcony
L.backdrop(190, 200, G - 7, G, CELLAR)
L.backdrop(193, 196, G - 7, G - 2, DOOR)
L.move('portal-galeria', 196, G - 8)
L.brushes(191, G - 8, 3, lift=4)
L.deco('lantern', 199, G - 8)
L.deco('papers', 193, G)

# --- 5. the scaffolds of an exhibition being hung, over the hole ------------------------------------------
hall(204, 270, 5, MARBLE, RED, arches=0)
L.hole(206, 266)
L.backdrop(206, 266, G, L.H, CELLAR)
spans = [(208, 17, 3), (215, 15, 3), (222, 17, 2), (228, 14, 3), (235, 12, 2), (241, 15, 3), (248, 13, 3),
         (255, 16, 2), (261, 14, 3)]
for c, r, w in spans:
    walk(c, r, w)
    L.backdrop(c + w // 2, c + w // 2 + 1, r + 1, L.H, PLANK)  # the poles of the scaffold
for c, r, w in spans[::2]:
    L.brushes(c, r, w, lift=4)
L.add('batling', 225, 13)
L.add('batling', 245, 11)
L.add('vampling', 249, 13)
decor([('scaffold', 203, G), ('papers', 199, G), ('painting', 237, 8), ('painting', 262, 9), ('paper-tower', 223, 17)])
L.arc(231, 14, 4, height=2)

# --- 6. Zasadzka: the storeroom of the exhibition. A mother among the crates, turpentine spilt -------------
hall(266, 336, 7, CELLAR, PLANK, arches=0)
L.move('main-checkpoint-2', 269, G)
crates = [(275, G - 2, 3), (281, G - 3, 2), (286, G - 4, 3), (296, G - 2, 2), (306, G - 3, 3), (318, G - 2, 3)]
for c, r, w in crates:
    L.solid(c, c + w, r, G, PLANK)
    L.brushes(c, r, w, lift=4)
L.add('turpentine', 279, G)
L.add('turpentine', 292, G)
L.add('turpentine', 313, G)
L.add('vampireMother', 301, G)
L.vampire(284, G, [(287, G - 4), (310, G)])
L.vampire(323, G, [(307, G - 3), (298, G)])
L.add('garlic', 287, G - 4)
decor([('paper-tower', 272, G), ('papers', 290, G), ('easel', 299, G - 2), ('papers', 315, G), ('paper-tower', 327, G),
       ('lamp', 331, G)])

# --- 7. the arena: the main hall, Trytytka in her mask -----------------------------------------------------
hall(336, 384, 3, MARBLE, RED, arches=8)
L.add('checkpoint', 340, G, oid='main-checkpoint-arena')
L.move('main-arena-1', 362, G, width=28, hits=5, pace=1.1)
L.add('garlic', 354, G)
plinth(352, G - 3, 2)
plinth(371, G - 3, 2)
hang('painting', [349, 358, 366, 375], G - 6)
decor([('statue', 345, G), ('statue', 380, G), ('bench', 362, G)])
L.move('main-npc-5', 377, G)

# --- 8. the garlic vault, then the vitrines over the hole, under the lights --------------------------------
hall(384, 456, 6, BLUE, TEAL, arches=0)
vault(386, ['main-greyBlock-5', 'main-greyBlock-6', 'main-greyBlock-7', 'main-greyBlock-8'], ['main-garlic-2'])
L.hole(394, 446)
L.backdrop(394, 446, G, L.H, CELLAR)
cases = [(396, 17, 2), (402, 15, 2), (408, 17, 2), (414, 14, 2), (420, 16, 6), (430, 14, 2), (436, 16, 2), (442, 15, 2)]
for c, r, w in cases:
    plinth(c, r, w)
    L.paint(c, c + w, r + 1, r + 3, LIT)                      # the glass of the vitrine
    L.brushes(c, r, w, lift=4)
L.move('main-batling-2', 411, 13)
L.move('main-batling-3', 433, 12)
L.add('lightVampire', 422, 16)
decor([('spotlight', 390, G), ('spotlight', 448, G), ('easel', 422, 16), ('easel', 425, 16)])

# --- 9. the last hall: hunters and their trouble, Dadi by the way out -----------------------------------------
hall(456, 512, 6, PINK, RED, arches=10)
L.move('main-checkpoint-3', 449, G)
L.move('main-hunter-2', 458, G)
L.move('main-vampling-2', 466, G)
L.move('main-vampling-3', 472, G)
L.vampire(469, G, [(476, G), (460, G)])
L.move('main-trigger-1', 480, G)
L.move('main-npc-6', 483, G)
high_shelf(489, 'main-onion-2')
L.move('main-finish-1', 504, G)
decor([('bench', 463, G), ('poster', 477, G), ('urn', 494, G), ('banner', 499, G), ('lamp', 508, G)])
hang('painting', [462, 470, 486], G - 5)
L.brushes(460, G, 3, lift=4)

L.run(['portal-galeria', 'main-npc-2', 'main-garlic-1'])
