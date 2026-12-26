"""Opieka nad kotami: a friend's flat in the evening, as big as a house, with Kosma and Roma behind Lomdi.

The flat is cut open like Haweli: rooms carved out of its walls. One road leads to the door, now along the floor, now
over the furniture and through the loft; the rooms behind grey blocks are for the curious.
"""
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('opieka-nad-kotami', 500, 36,
          new=dict(name='Opieka nad kotami', theme='flat', heroineColor=6, tutorials=True, cats=True))
G = L.G        # 31: the floor
LOFT = 15      # the floor of the loft, over the rooms
CEIL = 17      # the first free row under it
SOFA, DRAWERS, ENAMEL, BOOKS = 'upholstery', 'drawers', 'enamel', 'book-row'
PLANK, TEAL, RED, PURPLE, WATER = 'planks', 'cloth-teal', 'cloth-red', 'cloth-purple', 'water'
PINK, YELLOW = 'wall-plaster-pink', 'wall-plaster-yellow'       # soap
ROSE, OCHRE, WALL_TILES, NIGHT = 'wallpaper-rose', 'wallpaper-ochre', 'wallpaper-tiles', 'window-night'


def room(c0, c1, top=CEIL, floor=G, wall=None):
    """A room cut out of the house; with `wall`, papered with it instead of the blue of the flat."""
    L.clear(c0, c1, top, floor)
    if wall:
        L.backdrop(c0, c1, top, floor, wall)


def doorway(c, floor=G, h=5):
    """A way through a wall two wide, always open."""
    L.clear(c, c + 2, floor - h, floor)


def grey_door(c, floor=G):
    """A way through a wall two wide, shut with grey blocks: a Zryw opens it. Floor on both sides."""
    L.clear(c, c + 2, floor - 2, floor)
    for cc in (c, c + 1):
        for r in (floor, floor - 1):
            L.add('greyBlock', cc, r)


def furniture(c, top, w, skin, base=G):
    L.solid(c, c + w, top, base, skin)


def table(c, top, w, skin=PLANK):
    """A board on two legs: one walks under it or over it."""
    L.plat(c, top, w, skin)
    for leg in (c, c + w - 1):
        L.backdrop(leg, leg + 1, top + 1, G, PLANK)


def brushes(c, r, w):
    """Along the top of something w wide: every other column when it is long."""
    step = 2 if w >= 5 else 1
    L.brushes(c, r, (w + step - 1) // step, step=step, lift=4)


def decor(items):
    for name, c, r in items:
        L.deco(name, c, r)


L.solid(0, L.W, 0, L.H)

# --- 1. Przedpokój: the cats, two slippers too many, the first Wampirki are theirs ------------------------------------
room(2, 53)
L.add('start', 4, G)
L.add('trigger', 7, G, sceneId='R2-K-01')
L.add('trigger', 17, G, sceneId='R2-K-02')
furniture(22, G - 2, 5, DRAWERS)                              # the shoe cabinet
L.plat(29, G - 4, 4, PLANK)                                   # the hat shelf
brushes(23, G - 2, 3)
brushes(29, G - 4, 4)
L.add('vampling', 31, G)
L.add('vampling', 48, G)
furniture(36, G - 5, 9, DRAWERS)                              # the wardrobe in the hall, hollow: the first secret
room(38, 43, G - 4, G, ROSE)
grey_door(36)
grey_door(43)
brushes(38, G, 5)
L.plat(33, G - 3, 2, PLANK)
brushes(38, G - 5, 5)
decor([('coat-rack', 13, G), ('coat-rack', 15, G), ('carton', 10, G), ('yarn', 20, G), ('floor-lamp', 46, G),
       ('carton', 51, G)])

# --- 2. Kuchnia: worktops, a sink like a lake, the fridge is a tower; the pantry in the loft --------------------------
doorway(53)
room(55, 138)
L.backdrop(55, 138, G - 6, G, WALL_TILES)                     # tiles up to her shoulder
L.add('checkpoint', 57, G)
furniture(62, G - 2, 9, DRAWERS)
L.paint(62, 71, G - 2, G - 1, ENAMEL)
furniture(71, G - 4, 5, DRAWERS)
furniture(76, G - 7, 7, ENAMEL)                               # the fridge
brushes(63, G - 2, 6)
brushes(72, G - 4, 3)
L.vampire(66, G - 2, [(73, G - 4), (59, G)])
L.hole(84, 100)                                               # the sink
L.clear(84, 100, CEIL, L.H)
L.backdrop(84, 100, G, L.H, WATER)
for r in range(0, CEIL):
    for c in range(84, 100):
        L.t[r][c] = '#'
for c, r, w in [(86, G - 1, 2), (91, G - 2, 2), (96, G - 1, 2)]:   # plates drying in it
    L.solid(c, c + w, r, r + 1, ENAMEL)
    brushes(c, r, w)
for c in (89, 94):
    L.add('waterVampire', c, G + 3)
for c, r, w in [(86, G - 8, 4), (93, G - 7, 4), (100, G - 6, 4)]:  # the cupboards: the way over the sink
    L.solid(c, c + w, r, r + 1, DRAWERS)
    brushes(c, r, w)
L.add('batling', 92, G - 11)
table(105, G - 3, 10)
brushes(106, G - 3, 8)
L.add('guardVampire', 109, G)
L.add('catnip', 111, G - 3)
decor([('washing-machine', 101, G), ('cat-bowls', 124, G), ('table-for-two', 118, G)])
L.add('trigger', 121, G, sceneId='R2-K-03')
L.add('npc', 128, G, characterId='bechehra', sceneId='', until='R2-K-03')
# the pantry over the fridge
L.clear(77, 80, LOFT, CEIL)
L.plat(80, G - 10, 2, PLANK)
L.plat(77, G - 13, 2, PLANK)
room(74, 84, 8, LOFT, OCHRE)
room(86, 100, 8, LOFT, OCHRE)
grey_door(84, LOFT)
L.plat(88, LOFT - 3, 4, BOOKS)
L.plat(94, LOFT - 3, 4, PLANK)
brushes(88, LOFT - 3, 4)
brushes(94, LOFT - 3, 4)
L.add('garlic', 90, LOFT)
L.add('onion', 96, LOFT)
decor([('pots', 92, LOFT), ('spices', 97, LOFT)])

# --- 3. Korytarz: a low, quiet passage with photographs ---------------------------------------------------------------
doorway(138)
room(140, 184, G - 9)
L.add('checkpoint', 143, G)
L.add('trigger', 158, G, sceneId='R2-K-04')
furniture(170, G - 2, 4, DRAWERS)
brushes(170, G - 2, 4)
L.add('vampling', 178, G)
decor([('floor-lamp', 147, G), ('photo-gap', 161, G - 4), ('floor-lamp', 166, G),
       ('yarn', 150, G)])

# --- 4. Salon: the Zasadzka around the sofa; the bookcase shuts the floor, the road goes up its shelves ----------------
doorway(184)
room(186, 268)
furniture(194, G - 3, 3, SOFA)                                # the sofa
furniture(197, G - 2, 14, SOFA)
furniture(211, G - 3, 3, SOFA)
L.backdrop(197, 211, G - 7, G - 2, 'sofa-back')
brushes(198, G - 2, 12)
L.add('garlic', 189, G)
L.add('guardVampire', 204, G - 2)
L.vampire(212, G - 3, [(195, G - 3), (221, G - 3), (190, G)])
L.add('batling', 201, G - 8)
table(217, G - 3, 8)
brushes(218, G - 3, 6)
L.add('vampling', 220, G)
L.add('clerkVampire', 228, G)
L.add('batling', 224, G - 8)
L.add('catnip', 216, G)
L.add('catnip', 230, G)
decor([('floor-lamp', 191, G), ('cat-tree', 232, G), ('yarn', 226, G)])
furniture(250, CEIL, 20, BOOKS)                               # the bookcase, up to the ceiling
for c, r, w in [(245, G - 3, 3), (240, G - 6, 3), (245, G - 9, 3), (240, G - 12, 4), (247, G - 14, 2)]:
    L.solid(c, c + w, r, r + 1, BOOKS)
    brushes(c, r, w)
# the reading room inside it
room(252, 268, G - 8, G, ROSE)
grey_door(250)
L.plat(254, G - 3, 4, BOOKS)
L.plat(260, G - 5, 5, BOOKS)
brushes(254, G - 3, 4)
brushes(260, G - 5, 5)
L.add('book', 265, G, bookId='book-cats')
decor([('floor-lamp', 262, G), ('yarn', 259, G)])

# --- 5. the loft over the bookcase, then down into the bathroom ---------------------------------------------------------
room(239, 302, 6, LOFT, ROSE)
for c in (241, 254, 276, 292):
    L.backdrop(c, c + 4, 8, 11, NIGHT)
L.clear(239, 250, LOFT, CEIL)
L.add('checkpoint', 251, LOFT)
furniture(256, LOFT - 2, 4, DRAWERS, base=LOFT)
furniture(264, LOFT - 4, 5, PLANK, base=LOFT)
furniture(269, LOFT - 2, 4, DRAWERS, base=LOFT)
brushes(256, LOFT - 2, 4)
brushes(264, LOFT - 4, 5)
L.vampire(271, LOFT - 2, [(258, LOFT - 2), (280, LOFT)])
L.add('batling', 262, LOFT - 6)
L.add('vampling', 278, LOFT)
L.add('turpentine', 284, LOFT)
decor([('carton', 253, LOFT), ('carton', 274, LOFT), ('poster', 289, LOFT)])
L.clear(294, 299, LOFT, CEIL)                                 # the hatch
L.brushes(296, LOFT + 4, 1)
L.brushes(296, LOFT + 7, 1)

# --- 6. Łazienka: a bath like a sea; the laundry behind the wall ---------------------------------------------------------
room(290, 350, CEIL, G, WALL_TILES)
for c in (300, 312, 324, 336):
    L.backdrop(c, c + 4, G - 11, G - 8, NIGHT)
room(272, 288, G - 8, G, OCHRE)
grey_door(288)
L.plat(275, G - 3, 4, PLANK)
brushes(275, G - 3, 4)
brushes(275, G, 5)
L.add('garlic', 274, G)
decor([('washing-machine', 280, G), ('washing-machine', 284, G)])
furniture(302, G - 2, 3, ENAMEL)                              # the edge of the bath
L.solid(302, 305, G, L.H, ENAMEL)
L.hole(305, 338)
for r in list(range(0, CEIL)):
    for c in range(305, 338):
        L.t[r][c] = '#'
L.backdrop(305, 338, G - 1, L.H, WATER)
soaps = [(308, G - 1, 2, PINK), (313, G - 3, 2, YELLOW), (318, G - 2, 3, PINK), (324, G - 4, 2, YELLOW), (329, G - 3, 2, PINK),
         (334, G - 1, 2, YELLOW)]
for c, r, w, skin in soaps:                                   # bars of soap afloat
    L.solid(c, c + w, r, r + 1, skin)
    brushes(c, r, w)
furniture(338, G - 2, 3, ENAMEL)
for c in (311, 316, 322, 332):
    L.add('waterVampire', c, G + 3)
L.add('batling', 316, G - 7)
L.add('batling', 328, G - 8)
L.add('checkpoint', 299, G)
L.add('catnip', 345, G)
decor([('bathtub', 291, G), ('litter-box', 342, G), ('cat-bowls', 347, G)])

# --- 7. Sypialnia: the bed for two, the chest of drawers up to the wardrobe with the Portal -------------------------------
doorway(350)
room(352, 418, G - 18)
L.add('checkpoint', 353, G)
furniture(358, G - 6, 2, DRAWERS)                             # the head of the bed
furniture(360, G - 2, 15, TEAL)
furniture(360, G - 3, 4, ENAMEL)                              # the pillows
L.plat(356, G - 3, 2, DRAWERS)
brushes(365, G - 2, 9)
L.add('trigger', 366, G - 2, sceneId='R2-K-05')
L.add('vampling', 373, G - 2)
furniture(382, G - 3, 5, DRAWERS)
furniture(387, G - 6, 5, DRAWERS)
L.plat(394, G - 9, 4, PLANK)
L.plat(388, G - 12, 4, PLANK)
furniture(400, G - 12, 12, PLANK, base=G - 5)                 # the wardrobe on the wall
L.paint(402, 406, G - 11, G - 5, 'door')
L.paint(407, 411, G - 11, G - 5, 'door')
brushes(382, G - 3, 4)
brushes(387, G - 6, 5)
brushes(394, G - 9, 4)
brushes(388, G - 12, 4)
L.add('batling', 392, G - 14)
L.vampire(398, G, [(389, G - 6), (412, G), (378, G)])
L.add('easel', 404, G)
L.add('guardVampire', 409, G)
L.add('catnip', 379, G)
decor([('floor-lamp', 377, G), ('carton', 401, G - 12), ('photo-gap', 369, G - 7), ('floor-lamp', 415, G)])
closet = L.room('opieka-nad-kotami-room', 54, 24, name='Szafa')
closet.solid(0, 54, closet.G, 24)
closet.solid(0, 2, 0, 24)
closet.solid(52, 54, 0, 24)
L.portal_pair(closet, 408, G - 12, 4, closet.G)
K = closet.G
for c, r, w, skin in [(12, K - 2, 5, DRAWERS), (20, K - 4, 4, PLANK), (27, K - 7, 4, RED), (34, K - 10, 5, PURPLE),
                      (42, K - 7, 4, TEAL), (46, K - 3, 4, PLANK)]:
    closet.solid(c, c + w, r, r + 1, skin)
    closet.brushes(c, r, w, lift=4)
closet.add('garlic', 36, K - 10)
closet.add('onion', 47, K)
closet.brushes(24, K, 8, lift=4)
for name, c, r in [('carton', 8, K), ('yarn', 18, K), ('carton', 38, K), ('cat-tree', 33, K), ('coat-rack', 50, K)]:
    closet.deco(name, c, r)
closet.targets = ['opieka-nad-kotami-room-garlic-1', 'opieka-nad-kotami-room-onion-1']

# --- 8. Pokój kotów: a rest before the fight ------------------------------------------------------------------------------
doorway(418)
room(420, 447, G - 9)
L.add('cook', 427, G)
L.add('garlic', 433, G)
L.add('checkpoint', 442, G)
decor([('cat-tree', 422, G), ('cat-bowls', 430, G), ('cat-tree', 438, G), ('yarn', 434, G), ('litter-box', 444, G)])

# --- 9. the arena: the big carpet. Trytytka in her mask, and Kosma who loves curly hair ---------------------------------------
doorway(447)
room(449, 489, G - 17)
L.paint(449, 489, G, G + 1, RED)
L.plat(457, G - 3, 4, SOFA)
L.plat(477, G - 3, 4, SOFA)
L.add('arena', 469, G, characterId='trytytka', width=28, hits=7, attacks=['scream', 'brushes', 'shield', 'burst'],
      masked=True, introScene='R2-K-06', fleeScene='R2-K-07', pace=1.3)
L.add('garlic', 469, G)
decor([('floor-lamp', 451, G), ('floor-lamp', 486, G), ('yarn', 459, G - 3)])

# --- 10. the front door ------------------------------------------------------------------------------------------------------
doorway(489)
room(491, 498, G - 9)
L.add('finish', 494, G)
decor([('carton', 491, G)])

print('decors left as they were:', L.nudge_decors())
L.run(['portal-opieka-nad-kotami', 'main-book-1', 'main-onion-1', 'main-garlic-1'])
