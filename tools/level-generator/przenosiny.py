"""Przenosiny: the studio moves across the bazaar. The procession walks below, Lomdi runs over the awnings above it.

The route of the procession (from the first stop to the last) climbs at most two tiles at a time and has nothing
solid one or two tiles over its floor: the procession would take it for a step. Awnings over it hang three tiles up
or higher. Checkpoints only after the last stop.
"""
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('przenosiny', 482, 24)
G = L.G  # 19
BRICK, YELLOW, PINK, BLUE, MARBLE, SAND = 'wall-brick', 'wall-plaster-yellow', 'wall-plaster-pink', 'wall-plaster-blue', 'wall-marble', 'wall-sandstone'
RED_ROOF, TEAL_ROOF = 'roof-red', 'roof-teal'
RED, TEAL, PURPLE, PLANK, WATER, WINDOW, LIT, DOOR = 'cloth-red', 'cloth-teal', 'cloth-purple', 'planks', 'water', 'window', 'window-lit', 'door'


def awning(c, r, w, cloth=RED):
    """A cloth awning on two poles: solid on top, nothing in the way below."""
    L.plat(c, r, w, cloth)
    L.backdrop(c, c + 1, r + 1, G, PLANK)
    L.backdrop(c + w - 1, c + w, r + 1, G, PLANK)


def steps(c, rows, w=3, skin=SAND):
    """Stairs of the ghat-like square: each step solid down to the ground."""
    for r in rows:
        L.solid(c, c + w, r, G, skin)
        c += w
    return c


def wave(oid, c, r, **data):
    if oid:
        return L.move(oid, c, r, **data)
    return L.add('wave', c, r, **data)


def decor(items):
    for name, c, r in items:
        L.deco(name, c, r)


def vault(c, ids, inside, r=G):
    n = len(inside)
    L.plat(c, r - 3, n + 2, PLANK)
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

# --- 1. the old studio: Izabela, the cart and the procession --------------------------------------------
L.house(0, 26, 8, BRICK, RED_ROOF, window=WINDOW, door=DOOR)
L.move('main-start-1', 3, G)
L.move('main-trigger-1', 6, G)
L.move('main-npc-1', 9, G)
L.move('main-trigger-2', 11, G)
for oid, c in [('main-marcher-8', 13), ('main-marcher-1', 14), ('main-marcher-6', 15), ('main-marcher-2', 16),
               ('main-marcher-3', 17), ('main-marcher-7', 18), ('main-marcher-4', 19), ('main-marcher-5', 20),
               ('main-marcher-9', 21)]:
    L.move(oid, c, G)
L.move('przenosiny-stop-1', 23, G)
decor([('banner', 1, G), ('paper-tower', 8, G), ('statue', 25, G), ('easel', 27, G), ('desk', 30, G),
       ('papers', 30, G - 2)])

# --- 2. the bazaar lane: guards in folders, a hole, the awnings ------------------------------------------
L.house(32, 14, 10, YELLOW, TEAL_ROOF, window=WINDOW, door=DOOR)
L.house(50, 12, 9, PINK, RED_ROOF, window=WINDOW)
L.house(66, 16, 11, BLUE, RED_ROOF, window=WINDOW, door=DOOR)
L.move('main-hook-1', 31, G)
L.hole(36, 39, WATER)
awning(40, G - 3, 5, RED)
awning(47, G - 5, 4, TEAL)
L.brushes(40, G - 3, 5, lift=4)
L.brushes(47, G - 5, 4, lift=4)
wave('main-wave-1', 44, G, count=2, every=3)
L.move('main-hook-2', 52, G)
L.move('main-hunter-1', 55, G)
wave('main-wave-2', 58, G, count=4, every=2)
L.hole(62, 66, WATER)
L.arc(61, G, 6, height=2)
wave('main-wave-3', 72, G - 4, count=3, every=3)
high_shelf(79, 'main-onion-1')
L.move('main-hook-3', 86, G)
decor([('stall-red', 34, G), ('spices', 45, G), ('pots', 56, G), ('stall-teal', 70, G), ('charpai', 75, G),
       ('marigolds', 88, G), ('lantern', 42, G - 3), ('lantern', 49, G - 5)])

# --- 3. up the awnings to the portal on the roof, then the stop by the well -----------------------------
L.house(90, 26, 7, YELLOW, RED_ROOF, window=LIT, door=DOOR)
awning(92, G - 3, 3, PURPLE)
awning(98, G - 5, 3, RED)
L.plat(103, G - 7, 8, RED_ROOF)                              # a roof
L.backdrop(103, 111, G - 6, G, YELLOW)
L.move('portal-przenosiny', 107, G - 7)
L.brushes(92, G - 3, 3, lift=4)
L.brushes(98, G - 5, 3, lift=4)
L.brushes(104, G - 7, 2, lift=4)
L.move('main-trigger-3', 112, G)
L.move('przenosiny-stop-2', 116, G)
decor([('kiosk', 96, G), ('lantern', 109, G - 7), ('pots', 114, G), ('parasol', 120, G)])

# --- 4. the square up the steps, the canal, the masks ----------------------------------------------------
L.house(124, 36, 6, SAND, TEAL_ROOF, window=WINDOW)
top = G - 4
c = steps(122, [G - 1, G - 2, G - 3])
L.solid(c, 158, top, G, SAND)                                # the square
steps(158, [G - 2])
L.move('main-hook-4', 136, top)
wave(None, 142, top, enemy='guardVampire', count=1, delay=3, every=1)
wave(None, 150, top, enemy='vampling', count=4, delay=7, every=2)
L.add('batling', 146, top - 4)
L.brushes(138, top, 4, lift=4)
awning(143, top - 3, 6, TEAL)                                # a stall on the square
L.brushes(143, top - 3, 6, lift=4)
L.hole(164, 168, WATER)
awning(171, G - 3, 4, RED)
awning(178, G - 5, 3, PURPLE)
awning(184, G - 3, 4, TEAL)
for a, r, w in [(171, G - 3, 4), (178, G - 5, 3), (184, G - 3, 4)]:
    L.brushes(a, r, w, lift=4)
wave('main-wave-4', 176, G, count=4, every=2)
wave('main-wave-5', 182, G, count=2, every=5)
L.add('hook', 190, G)
L.add('stop', 200, G, oid='przenosiny-stop-4', wreaths=3)
decor([('chhatri', 140, top), ('diyas', 133, top), ('marigolds', 152, top), ('boat', 166, G + 1),
       ('stall-teal', 193, G), ('spices', 197, G)])

# --- 5. the narrow lane: holes, rooftops, everything at once -----------------------------------------------
L.house(204, 18, 8, PINK, RED_ROOF, window=WINDOW, door=DOOR)
L.house(226, 20, 9, BLUE, TEAL_ROOF, window=WINDOW)
L.house(250, 16, 7, YELLOW, RED_ROOF, window=LIT, door=DOOR)
L.house(270, 22, 8, PINK, TEAL_ROOF, window=WINDOW)
for a, b in [(206, 209), (216, 220), (230, 233), (245, 249)]:
    L.hole(a, b, WATER)
roofs = [(209, G - 3, 4, RED), (215, G - 5, 4, TEAL), (222, G - 3, 5, PURPLE), (233, G - 3, 5, RED), (240, G - 5, 4, TEAL),
         (251, G - 3, 5, PURPLE)]
for a, r, w, cloth in roofs:
    awning(a, r, w, cloth)
    L.brushes(a, r, w, lift=4)
L.add('hook', 213, G)
L.add('hook', 238, G)
L.add('hook', 262, G)
wave(None, 224, G - 5, enemy='batling', count=4, delay=5, every=3)
wave(None, 240, G, enemy='vampling', count=5, delay=8, every=2)
wave(None, 258, G, enemy='specialVampire', count=2, delay=14, every=5)
wave(None, 272, G, enemy='guardVampire', count=2, delay=18, every=4)
L.arc(244, G, 7, height=2)
decor([('stall-red', 266, G), ('kiosk', 276, G), ('parasol', 282, G), ('charpai', 287, G), ('lantern', 211, G - 3),
       ('lantern', 236, G - 3)])
L.move('przenosiny-stop-3', 290, G)

# --- 6. the arena: the courtyard of the new building ---------------------------------------------------------
L.house(294, 34, 4, MARBLE, RED_ROOF, window=LIT, door=None, step=5, first=1)
L.move('main-arena-1', 311, G, width=28, hits=6, pace=1.2)
L.plat(299, G - 3, 3, PLANK)
L.plat(320, G - 3, 3, PLANK)
L.add('garlic', 310, G)
decor([('statue', 297, G), ('easel', 305, G), ('paper-tower', 315, G), ('statue', 326, G), ('banner', 301, G - 3),
       ('banner', 321, G - 3)])
L.move('main-npc-2', 324, G)

# --- 7. Zasadzka: the yard of the builders, a clerk on the crates ---------------------------------------------
L.house(330, 40, 6, MARBLE, TEAL_ROOF, window=WINDOW, door=DOOR, step=5)
L.move('main-checkpoint-1', 331, G)
L.solid(344, 347, G - 2, G, PLANK)
L.solid(354, 358, G - 3, G, PLANK)
L.move('main-guardVampire-1', 340, G)
L.move('main-vampling-1', 350, G)
L.add('clerkVampire', 356, G - 3)
L.vampire(362, G, [(345, G - 2), (352, G)], oid='main-vampire-1')
L.brushes(344, G - 2, 3, lift=4)
L.add('vampling', 366, G)
decor([('scaffold', 336, G), ('papers', 350, G), ('paper-tower', 360, G)])

# --- 8. the scaffold of the new building, over the pit of its cellar --------------------------------------------
L.house(372, 32, 5, MARBLE, None, window='opening', step=4, first=1)   # walls without a roof yet
L.hole(372, 404)
L.backdrop(372, 404, G, L.H, 'wall-cellar')
spans = [(372, G - 2, 3), (378, G - 5, 3), (384, G - 8, 4), (391, G - 8, 6), (400, G - 5, 3)]
for a, r, w in spans:
    L.plat(a, r, w, PLANK)
    L.backdrop(a, a + 1, r + 1, L.H, PLANK)                  # the poles of the scaffold
    L.backdrop(a + w - 1, a + w, r + 1, L.H, PLANK)
    L.brushes(a, r, w, lift=4)
L.add('batling', 389, G - 10)
L.add('clerkVampire', 395, G - 8)
L.add('batling', 404, G - 7)
decor([('scaffold', 410, G), ('lantern', 386, G - 8)])

# --- 9. the new studio: the onion shelf, the vault, a mother in the paint, Dadi --------------------------------
L.house(410, 72, 7, YELLOW, RED_ROOF, window=LIT, door=DOOR)
L.add('checkpoint', 408, G, oid='main-checkpoint-yard')
high_shelf(418, 'main-onion-2')
vault(428, ['main-greyBlock-1', 'main-greyBlock-2', 'main-greyBlock-3', 'main-greyBlock-4'],
      ['main-brush-7', 'main-brush-8', 'main-brush-9'])
L.solid(440, 442, G - 2, G, PLANK)
L.add('vampireMother', 447, G)
L.add('turpentine', 444, G)
L.add('turpentine', 451, G)
L.solid(454, 456, G - 2, G, PLANK)
L.brushes(440, G - 2, 2, lift=4)
L.brushes(454, G - 2, 2, lift=4)
L.move('main-npc-3', 468, G)
L.move('main-finish-1', 476, G)
decor([('easel', 436, G), ('statue', 460, G), ('desk', 464, G), ('papers', 464, G - 2), ('banner', 473, G),
       ('lamp', 480, G)])

L.run(['portal-przenosiny'])
