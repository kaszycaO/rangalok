"""Wspólnota: a night in a small French village. Garlic beds on terraces, a bell tower, a mill stream, the roofs.

A night level: she sees a small circle around her and the lit candles. The hardest jumps have a candle near them.
"""
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('wspolnota', 500, 26)
G = L.G  # 21
SAND, MARBLE, YELLOW, BLUE, PINK = 'wall-sandstone', 'wall-marble', 'wall-plaster-yellow', 'wall-plaster-blue', 'wall-plaster-pink'
GREY_ROOF, RED_ROOF, TEAL_ROOF = 'roof-grey', 'roof-red', 'roof-teal'
LIT, WINDOW, DOOR, OPEN, PLANK, WATER, HEDGE, CELLAR = 'window-lit', 'window', 'door', 'opening', 'planks', 'water', 'hedge', 'wall-cellar'


def candle(oid, c, r):
    return L.move(oid, c, r) if oid else L.add('candle', c, r)


def bed(c, top, w):
    """A terrace of garlic beds: stone down to the ground, a strip of green on top."""
    L.solid(c, c + w, top, G, SAND)
    L.paint(c, c + w, top, top + 1, HEDGE)


def roof(c, top, w, wall, tiles, window=WINDOW):
    """A house to run over: solid from its roof down to the ground."""
    L.block(c, w, top, wall, tiles, window=window)


def stream(c0, c1):
    L.hole(c0, c1, WATER)


def decor(items):
    for name, c, r in items:
        L.deco(name, c, r)


def vault(c, ids, inside, r=G):
    n = len(inside)
    L.plat(c, r - 3, n + 2, SAND)
    walls = iter(ids)
    for wall in (c, c + n + 1):
        L.move(next(walls), wall, r)
        L.move(next(walls), wall, r - 1)
    for i, oid in enumerate(inside):
        L.move(oid, c + 1 + i, r)


def high_shelf(c, oid, n=3):
    """An onion five tiles up, for Podskok radości. Nothing three tiles high within eight columns."""
    L.plat(c, G - 5, n, PLANK)
    L.move(oid, c + n // 2, G - 5)


L.ground(0, L.W)

# --- 1. the village street: Father Benoît and the first candle -------------------------------------------------
L.house(0, 14, 11, YELLOW, RED_ROOF, window=LIT, door=DOOR)
L.house(18, 12, 12, BLUE, GREY_ROOF, window=LIT, door=DOOR)
L.move('main-start-1', 4, G)
L.move('main-trigger-1', 7, G)
L.move('main-npc-1', 13, G)
candle('main-candle-1', 17, G)
decor([('lantern', 2, G), ('bench', 10, G), ('urn', 23, G), ('marigolds', 27, G), ('wreath', 6, G - 4),
       ('wreath', 22, G - 4)])
L.brushes(30, G, 3, lift=4)

# --- 2. the garlic terraces: masks come for the ail, a vampire among the beds --------------------------------------
L.house(36, 60, 9, SAND, GREY_ROOF, window=OPEN, step=5, first=2)  # the wall of the farm
for c, top, w in [(38, G - 2, 4), (45, G - 4, 5), (50, G - 2, 3), (53, G - 6, 4), (57, G - 3, 3), (60, G - 4, 5), (68, G - 2, 4)]:
    bed(c, top, w)
    L.brushes(c, top, w, lift=4)
stream(42, 45)                                                # a ditch between the first beds
candle('main-candle-2', 46, G - 4)
candle('main-candle-3', 62, G - 4)
L.vampire(56, G - 6, [(70, G - 2), (40, G - 2)], oid='main-vampire-1')
L.move('main-specialVampire-1', 76, G)
L.move('main-batling-1', 55, G - 9)
L.add('vampling', 80, G)
high_shelf(86, 'main-onion-1')
candle('main-candle-4', 92, G)
decor([('pots', 50, G - 4), ('marigolds', 64, G - 4), ('wreath', 57, G - 9), ('charpai', 79, G), ('urn', 95, G)])

# --- 3. the church square: Ruti on retreat, and the bell tower with the portal ----------------------------------------
L.house(98, 30, 6, MARBLE, GREY_ROOF, window=LIT, door=DOOR, step=5, first=2)   # the church
L.move('main-checkpoint-1', 98, G)
L.move('main-npc-2', 104, G)
L.move('ruti-jokes', 104, G)
L.move('main-npc-3', 108, G)
decor([('bench', 112, G), ('statue', 116, G), ('diyas', 120, G), ('lamp', 124, G)])
# the bell tower: a Wspinaczka, falling off brings her back to the square
L.backdrop(128, 138, 2, G, SAND)
L.backdrop(130, 136, 1, 2, GREY_ROOF)
L.backdrop(131, 135, 4, 7, OPEN)                              # the bells
for c, r, w in [(127, G - 3, 2), (131, G - 6, 2), (135, G - 9, 2), (130, G - 12, 3)]:
    L.plat(c, r, w, PLANK)
L.plat(134, G - 15, 5, PLANK)
L.move('portal-wspolnota', 137, G - 15)
L.brushes(130, G - 12, 3, lift=4)
L.brushes(134, G - 15, 2, lift=4)
candle('main-candle-5', 135, G - 9)
L.add('batling', 132, G - 13)

# --- 4. the mill stream: stepping stones, the drowned in the water -----------------------------------------------------
L.house(150, 16, 11, SAND, RED_ROOF, window=LIT, door=None)   # the mill
L.backdrop(146, 150, G - 8, G, PLANK)                        # its wheel
stream(144, 196)
stones = [(148, G - 1, 2), (154, G - 2, 2), (160, G, 3), (167, G - 2, 2), (173, G - 1, 2), (179, G - 3, 3), (186, G - 1, 2),
          (192, G - 2, 2)]
for c, r, w in stones:
    L.solid(c, c + w, r, L.H, SAND)
    L.brushes(c, r, w, lift=4)
for c in (151, 157, 164, 170, 183, 189):
    L.add('waterVampire', c, G + 3)
candle(None, 160, G)
candle(None, 180, G - 3)
decor([('lantern', 147, G - 1), ('urn', 199, G)])
L.move('main-checkpoint-2', 200, G)

# --- 5. Zasadzka: the cloister. Masks, a vampire on the arcade, bats after the candles -----------------------------------
L.house(204, 52, 8, MARBLE, GREY_ROOF, window=OPEN, step=5, first=2)
L.plat(210, G - 4, 10, MARBLE)                               # the galleries of the cloister
L.plat(238, G - 4, 10, MARBLE)
for c in (210, 219, 238, 247):
    L.backdrop(c, c + 1, G - 3, G, MARBLE)
L.solid(225, 233, G - 2, G, SAND)                            # the well in the middle
candle('main-candle-6', 222, G)
candle('main-candle-7', 236, G)
candle(None, 229, G - 2)
L.add('specialVampire', 214, G)
L.add('specialVampire', 244, G)
L.vampire(229, G - 2, [(213, G - 4), (242, G - 4), (250, G)])
L.add('batling', 216, G - 7)
L.add('batling', 242, G - 7)
L.brushes(211, G - 4, 8, lift=4)
L.brushes(239, G - 4, 8, lift=4)
vault(250, ['main-greyBlock-1', 'main-greyBlock-2', 'main-greyBlock-3', 'main-greyBlock-4'],
      ['main-brush-1', 'main-brush-2', 'main-brush-3'])
decor([('statue', 206, G), ('urn', 226, G - 2), ('urn', 232, G - 2), ('diyas', 234, G), ('wreath', 229, G - 6)])

# --- 6. the arena: the field by the chapel, candles at its edges ----------------------------------------------------------
L.house(258, 10, 9, SAND, GREY_ROOF, window=LIT, door=DOOR)  # a small chapel
L.add('checkpoint', 262, G, oid='main-checkpoint-arena')
L.move('main-arena-1', 284, G, width=28, hits=7, pace=1.3)
L.plat(275, G - 3, 3, PLANK)
L.plat(291, G - 3, 3, PLANK)
candle(None, 272, G)
candle(None, 296, G)
L.add('garlic', 284, G)
decor([('bench', 280, G), ('lantern', 276, G - 3), ('lantern', 292, G - 3), ('marigolds', 287, G)])
L.move('main-npc-4', 300, G)

# --- 7. over the roofs of the village: alleys between them, masks below -------------------------------------------------------
houses = [(306, G - 3, 7, YELLOW, RED_ROOF), (318, G - 5, 6, BLUE, GREY_ROOF), (329, G - 7, 7, PINK, TEAL_ROOF),
          (341, G - 5, 5, SAND, RED_ROOF), (351, G - 7, 6, YELLOW, GREY_ROOF), (362, G - 6, 7, BLUE, RED_ROOF),
          (374, G - 3, 6, PINK, GREY_ROOF)]
for c, top, w, wall, tiles in houses:
    roof(c, top, w, wall, tiles, window=LIT)
    L.brushes(c + 1, top, w - 2, lift=4)
for a, b in [(313, 318), (324, 329), (336, 341), (346, 351), (357, 362), (369, 374)]:
    L.hole(a, b)
    L.backdrop(a, b, G - 2, L.H, CELLAR)                     # the alley, deep down
candle('main-candle-8', 332, G - 7)
candle(None, 354, G - 7)
L.move('main-batling-2', 344, G - 9)
L.add('batling', 366, G - 10)
L.move('main-specialVampire-2', 383, G)
decor([('lantern', 308, G - 3), ('urn', 343, G - 5), ('lantern', 377, G - 3)])

# --- 8. the last street: the onion, the garlic vault, the way out -------------------------------------------------------------
L.house(386, 24, 10, SAND, RED_ROOF, window=LIT, door=DOOR)
L.house(416, 20, 11, YELLOW, GREY_ROOF, window=LIT, door=DOOR)
L.house(444, 22, 9, BLUE, RED_ROOF, window=LIT, door=DOOR)
L.move('main-checkpoint-3', 388, G)
high_shelf(398, 'main-onion-2')
L.add('specialVampire', 410, G)
L.add('vampling', 418, G)
L.vampire(426, G, [(440, G), (414, G)])
candle('main-candle-9', 406, G)
vault(432, ['main-greyBlock-5', 'main-greyBlock-6', 'main-greyBlock-7', 'main-greyBlock-8'], ['main-garlic-1'])
L.solid(446, 449, G - 2, G, SAND)
L.solid(453, 456, G - 3, G, SAND)
L.brushes(446, G - 2, 3, lift=4)
L.brushes(453, G - 3, 3, lift=4)
L.add('batling', 450, G - 6)
candle('main-candle-10', 460, G)
L.move('main-finish-1', 470, G)
decor([('bench', 392, G), ('wreath', 402, G - 8), ('marigolds', 422, G), ('lamp', 442, G), ('urn', 464, G),
       ('lantern', 476, G)])

L.run(['portal-wspolnota'])
