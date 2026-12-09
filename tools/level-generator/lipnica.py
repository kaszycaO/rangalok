"""Lipnica: the plein-air in Lipnica Murowana. Crocus meadows, the ceremony, the river, the lindens, the market square.

The last level before the boss: every vampire of the chapter, the longest jumps, the quickest Trytytka.
"""
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('lipnica', 540, 26)
G = L.G  # 21
HEDGE, MARBLE, SAND, PLANK, WATER, CELLAR = 'hedge', 'wall-marble', 'wall-sandstone', 'planks', 'water', 'wall-cellar'
YELLOW, PINK, BLUE, WHITE = 'wall-plaster-yellow', 'wall-plaster-pink', 'wall-plaster-blue', 'wall-marble'
RED_ROOF, GREY_ROOF, TEAL_ROOF = 'roof-red', 'roof-grey', 'roof-teal'
WINDOW, LIT, DOOR, OPEN, RED, PURPLE = 'window', 'window-lit', 'door', 'opening', 'cloth-red', 'cloth-purple'


def linden(c, top, w=7):
    """A linden behind: a crown of leaves on a trunk."""
    L.backdrop(c, c + w, top, top + 4, HEDGE)
    L.backdrop(c + 1, c + w - 1, top - 1, top, HEDGE)
    L.backdrop(c + w // 2, c + w // 2 + 1, top + 4, G, PLANK)


def meadow(c, n, step=3):
    """Crocuses in the grass, on whatever stands there (call it after the terrain), none over a hole."""
    for i in range(n):
        x = c + i * step
        if L.t[L.H - 1][x] != '#':
            continue
        r = L.H - 1
        while r > 0 and L.t[r - 1][x] == '#':
            r -= 1
        L.deco('marigolds', x, r)


def hill(c, top, w, skin=HEDGE):
    """A grassy mound: earth down to the ground, grass on top."""
    L.solid(c, c + w, top, G, SAND)
    L.paint(c, c + w, top, top + 1, skin)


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

# --- 1. the way into the village: Piedmont, the crocus meadow, the first vault --------------------------------------------
L.house(0, 12, 13, PLANK, GREY_ROOF, window=WINDOW, door=DOOR)    # a wooden cottage
L.move('main-start-1', 4, G)
L.move('main-trigger-1', 7, G)
L.move('main-npc-1', 11, G)
linden(14, 8)
meadow(16, 6)
vault(30, ['main-greyBlock-1', 'main-greyBlock-2', 'main-greyBlock-3', 'main-greyBlock-4'],
      ['main-brush-1', 'main-brush-2', 'main-brush-3'])
L.house(38, 12, 12, PLANK, RED_ROOF, window=LIT, door=DOOR)
decor([('bench', 26, G), ('lamp', 36, G)])

# --- 2. the ceremony of honorary citizenship: the mayor on the stage, then the guards ------------------------------------------
L.house(52, 34, 10, YELLOW, RED_ROOF, window=WINDOW, door=DOOR)  # the community hall
L.plat(56, G - 3, 12, PLANK)                                  # the stage
L.backdrop(56, 68, G - 2, G, PLANK)
L.move('main-npc-2', 62, G - 3)
decor([('banner', 57, G - 3), ('banner', 66, G - 3), ('director-chair', 52, G), ('director-chair', 70, G),
       ('director-chair', 73, G), ('director-chair', 76, G), ('lamp', 80, G)])
L.solid(54, 56, G - 1, G, PLANK)                              # steps up to it
L.brushes(57, G - 3, 4, lift=20)
L.move('main-guardVampire-1', 84, G)
L.move('main-specialVampire-1', 92, G)
L.add('hedgeVampire', 98, G)
hill(88, G - 2, 4)
hill(100, G - 3, 4)
L.brushes(88, G - 2, 4, lift=4)
L.brushes(100, G - 3, 4, lift=4)
meadow(90, 5, step=4)

# --- 3. the river: a broken bridge, the drowned under it, bats over it ------------------------------------------------------------
L.add('checkpoint', 105, G, oid='main-checkpoint-river')
L.hole(108, 176, WATER)
L.backdrop(108, 176, G - 1, G, PLANK)                        # what is left of the bridge rail
planks = [(110, G, 3), (117, G - 2, 2), (123, G - 1, 3), (130, G - 3, 2), (136, G - 1, 2), (142, G, 3), (149, G - 2, 2),
          (155, G - 4, 3), (162, G - 2, 2), (168, G - 1, 3)]
for c, r, w in planks:
    L.solid(c, c + w, r, r + 1, PLANK)
    L.backdrop(c + w // 2, c + w // 2 + 1, r + 1, L.H, PLANK)  # its pile
    L.brushes(c, r, w, lift=4)
for c in (114, 121, 133, 146, 159, 165):
    L.add('waterVampire', c, G + 3)
L.move('main-batling-1', 127, G - 6)
L.add('batling', 152, G - 7)
decor([('lantern', 110, G), ('lantern', 170, G - 1)])

# --- 4. the plein-air under the lindens; the portal in the tree house ---------------------------------------------------------------
for c, top in [(178, 6), (194, 8), (214, 5), (232, 7)]:
    linden(c, top, 9)
L.move('main-checkpoint-1', 178, G)
L.move('main-hunter-1', 186, G)
L.vampire(196, G, [(204, G - 3), (184, G)], oid='main-vampire-1')
L.add('vampling', 202, G)
decor([('easel', 182, G), ('easel', 190, G), ('easel', 200, G), ('bench', 207, G), ('easel', 225, G),
       ('painting', 228, G)])
L.move('main-trigger-2', 210, G)
# up the branches of the big linden: a Wspinaczka
for c, r, w in [(203, G - 3, 3), (208, G - 6, 3), (213, G - 9, 3), (218, G - 12, 2)]:
    L.plat(c, r, w, PLANK)
L.plat(213, G - 15, 7, PLANK)                                 # the tree house
L.backdrop(214, 219, G - 14, G - 12, PLANK)
L.move('portal-lipnica', 217, G - 15)
L.brushes(208, G - 6, 3, lift=4)
L.brushes(213, G - 9, 3, lift=4)
L.brushes(213, G - 15, 2, lift=4)
L.add('batling', 211, G - 12)
high_shelf(238, 'main-onion-1')
meadow(236, 4, step=4)

# --- 5. Zasadzka: up the hill of the wooden church. Everything at once --------------------------------------------------------------
L.house(266, 14, 8, PLANK, GREY_ROOF, window=OPEN, door=DOOR)   # the wooden church
L.backdrop(270, 274, 4, 8, PLANK)                             # its belfry
L.backdrop(269, 275, 3, 4, GREY_ROOF)
L.add('checkpoint', 248, G, oid='main-checkpoint-hill')
hill(254, G - 2, 6)
hill(260, G - 4, 6)
hill(266, G - 6, 14)
hill(280, G - 4, 5)
hill(285, G - 2, 5)
L.add('vampireMother', 272, G - 6)
L.add('clerkVampire', 262, G - 4)
L.add('hedgeVampire', 282, G - 4)
L.add('specialVampire', 294, G)
L.add('turpentine', 257, G - 2)
L.brushes(260, G - 4, 5, lift=4)
L.brushes(267, G - 6, 3, lift=4)
L.brushes(276, G - 6, 3, lift=4)
L.add('garlic', 254, G - 2)
decor([('urn', 266, G - 6), ('urn', 279, G - 6), ('statue', 289, G - 2), ('lantern', 297, G)])

# --- 6. the arena: the market square, the bench where someone sat --------------------------------------------------------------------
L.house(302, 14, 10, PINK, RED_ROOF, window=WINDOW, door=DOOR)
L.house(318, 12, 9, BLUE, TEAL_ROOF, window=WINDOW, door=DOOR)
L.house(332, 14, 10, YELLOW, RED_ROOF, window=WINDOW, door=DOOR)
L.move('main-checkpoint-2', 302, G)
L.move('main-arena-1', 324, G, width=30, hits=8, pace=1.5)
L.plat(312, G - 3, 3, PLANK)
L.plat(334, G - 3, 3, PLANK)
L.add('garlic', 316, G)
L.deco('bench', 324, G)                                       # where the grey silhouette sits (R2-4-04)
L.deco('half-mask', 324, G, after='R2-4-05')                 # the Półmaska she left on it
decor([('fountain', 318, G), ('lamp', 309, G), ('lamp', 339, G), ('urn', 330, G)])
L.move('main-npc-3', 342, G)

# --- 7. the orchard behind the square: the garlic vault, holes between the beds, guards and masks ------------------------------------
L.house(346, 10, 12, PLANK, RED_ROOF, window=LIT, door=DOOR)
vault(348, ['main-greyBlock-5', 'main-greyBlock-6', 'main-greyBlock-7', 'main-greyBlock-8'], ['main-garlic-1'])
for c in (358, 372, 388, 404):
    linden(c, 9, 7)
for a, b in [(360, 364), (370, 375), (382, 386), (394, 399)]:
    L.hole(a, b)
    L.backdrop(a, b, G, L.H, CELLAR)
for c, r, w in [(364, G - 2, 3), (376, G - 3, 3), (386, G - 2, 2), (390, G - 4, 3)]:
    hill(c, r, w)
    L.brushes(c, r, w, lift=4)
L.move('main-guardVampire-2', 368, G)
L.move('main-batling-2', 373, G - 6)
L.move('main-specialVampire-2', 380, G)
L.add('hedgeVampire', 402, G)
L.add('batling', 397, G - 7)
meadow(366, 3, step=1)

# --- 8. the last meadow: the onion, the hill of the cross, the way out -------------------------------------------------------------------
L.move('main-checkpoint-3', 412, G)
high_shelf(422, 'main-onion-2')
hill(436, G - 2, 5)
hill(441, G - 4, 4)
L.hole(445, 450)
hill(450, G - 5, 4)
L.hole(454, 459)
hill(459, G - 3, 5)
for c, r, w in [(436, G - 2, 5), (441, G - 4, 4), (450, G - 5, 4), (459, G - 3, 5)]:
    L.brushes(c, r, w, lift=4)
L.add('waterVampire', 447, G + 3)
L.add('waterVampire', 456, G + 3)
L.backdrop(445, 450, G, L.H, WATER)
L.backdrop(454, 459, G, L.H, WATER)
meadow(418, 8, step=3)
L.add('guardVampire', 470, G)
L.vampire(478, G, [(462, G - 3), (490, G)])
L.add('clerkVampire', 486, G)
L.add('vampling', 494, G)
L.add('vampling', 500, G)
linden(506, 7, 9)
L.house(516, 16, 11, PLANK, GREY_ROOF, window=LIT, door=DOOR)
L.move('main-finish-1', 530, G)
decor([('statue', 452, G - 5), ('bench', 510, G), ('lamp', 520, G), ('marigolds', 536, G)])

L.run(['portal-lipnica'])
