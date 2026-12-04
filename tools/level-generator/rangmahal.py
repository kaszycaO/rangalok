"""Rang Mahal: an abandoned film studio. Tall: sets, scaffolds, catwalks under the roof of the night."""
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('rangmahal', 608, 36)
G = L.G  # 31, the floor of a trench is row 35
PINK, BLUE, YELLOW, GREY = 'wall-plaster-pink', 'wall-plaster-blue', 'wall-plaster-yellow', 'wall-grey'
RED_ROOF, TEAL_ROOF, GREY_ROOF = 'roof-red', 'roof-teal', 'roof-grey'
LIT, WINDOW, DOOR, PLANK = 'window-lit', 'window', 'door', 'planks'
RED, PURPLE, TEAL = 'cloth-red', 'cloth-purple', 'cloth-teal'


def crate(c, r, w=2, skin=PLANK):
    L.solid(c, c + w, r, G, skin)


def prop(c, r, w, cloth=PLANK, base=None):
    """A platform of the set on two poles."""
    base = G if base is None else base
    L.plat(c, r, w, cloth)
    L.backdrop(c, c + 1, r + 1, base, PLANK)
    L.backdrop(c + w - 1, c + w, r + 1, base, PLANK)


def poles(c0, c1, top, step=6, base=None):
    """Scaffold poles behind."""
    base = G if base is None else base
    for c in range(c0, c1, step):
        L.backdrop(c, c + 1, top, base, PLANK)


L.ground(0, L.W)

# --- 1. the studio gate -------------------------------------------------------
L.house(0, 14, 18, PINK, RED_ROOF, window=WINDOW, door=DOOR)
L.move('main-start-1', 3, G)
L.move('main-bubble-1', 4, G)
L.move('main-decor-1', 9, G)
L.move('garlic-dadi', 12, G)
L.house(16, 10, 24, BLUE, TEAL_ROOF, window=LIT)            # the ticket booth
L.move('main-decor-2', 15, G)
crate(18, 29, 3)
crate(21, 27, 3)
L.block(24, 6, 25, YELLOW, RED_ROOF)                         # a container of props
L.person('resident-1', 27, 25, 'Jestem statystą od dwudziestu lat. Ciągle w tle.')
L.brushes(21, 27, 3, lift=4)
crate(30, 28, 3, PURPLE)
L.move('main-decor-3', 36, G)
L.deco('banner', 40, G)
L.house(42, 16, 20, PINK, RED_ROOF, window=LIT, door=DOOR)
prop(44, 28, 4, RED)
prop(50, 25, 4, TEAL)
L.brushes(50, 25, 4, lift=4)
L.move('main-vampling-1', 47, G)
L.move('main-easel-1', 56, G)

# --- 2. the director on his crane ---------------------------------------------
L.move('main-decor-4', 60, G)
L.move('main-decor-5', 61, G)
crate(64, 28, 2)
L.move('main-trigger-1', 68, G)
L.plat(70, 26, 6, PLANK)                                     # the crane, over the camera
L.backdrop(72, 73, 27, G, PLANK)
L.move('director-set', 73, 26)
L.move('main-decor-6', 71, 26)
L.move('main-decor-7', 79, G)
L.deco('clapper', 83, G)
crate(86, 29, 2)
L.add('vampling', 90, G)
L.deco('spotlight', 94, G)
L.move('main-checkpoint-1', 97, G)

# --- 3. a fake palace: the artist on its balcony ------------------------------
L.house(100, 18, 17, YELLOW, RED_ROOF, window=LIT, door=DOOR)
crate(101, 29, 2)
prop(104, 27, 5, PURPLE)
L.move('artist', 106, 27)
L.deco('painting', 108, 27)
prop(111, 24, 4, RED)
L.brushes(111, 24, 3, lift=4)
L.deco('poster', 117, G)

# --- 4. Zasadzka: a set flooded with turpentine, vamplings on the props --------
L.house(120, 46, 18, 'wall-grey-brick', GREY_ROOF, window=LIT, step=99, first=2)   # a sound stage
crate(119, 30, 3)
L.solid(122, 126, 28, 29, PURPLE)
for c, r, w in [(129, 28, 3), (135, 27, 3), (141, 28, 3), (147, 27, 4), (154, 28, 3)]:
    prop(c, r, w, TEAL if r == 27 else PURPLE)
L.solid(160, 164, 28, 29, PURPLE)
crate(164, 30, 3)
for c in range(124, 164, 2):
    L.add('turpentine', c, G)
L.add('vampling', 136, 27)
L.add('vampling', 148, 27)
L.vampire(155, 28, [(142, 28), (161, 28)])
for c in (126, 138, 151):
    L.arc(c, 28, 3, 1)
L.add('checkpoint', 172, G)

# --- 5. the stage: the orchestra pit, a mother between curtains, a rig above ---
floor = L.trench(176, 190, GREY, GREY)
prop(180, 29, 3, PLANK, base=floor)
prop(185, 28, 3, PLANK, base=floor)
L.deco('papers', 183, floor)
L.add('bubble', 182, floor, characterId='lomdi', lines=['Orkiestra też poszła do domu. Wszyscy poszli.'])
L.solid(190, 240, 29, G, RED)                               # the stage
L.backdrop(190, 240, 14, 29, 'opening')                     # the dark of the stage
L.backdrop(190, 194, 14, 29, RED)                            # curtains at the sides
L.backdrop(236, 240, 14, 29, RED)
L.backdrop(190, 240, 14, 16, RED)                            # and above
L.backdrop(189, 241, 13, 14, RED_ROOF)
L.move('main-decor-8', 192, 29)
L.move('main-decor-9', 238, 29)
L.move('main-vampireMother-1', 215, 29)
L.add('vampling', 222, 29)
prop(196, 26, 2, PLANK, base=29)
prop(200, 23, 2, PLANK, base=29)
L.plat(204, 20, 30, PLANK)                                   # the lighting rig
for c in (210, 222):
    L.deco('spotlight', c, 20)
L.move('garlic-stage', 216, 20)
L.brushes(205, 20, 3, lift=4)
L.brushes(228, 20, 3, lift=4)
L.move('main-easel-2', 246, G)
L.vampire(252, G, [(262, G), (236, 29)], oid='main-vampire-1')
L.move('main-decor-10', 258, G)
L.move('main-checkpoint-2', 266, G)

# --- 6. Safed paints on the roof of a set --------------------------------------
L.house(270, 14, 22, BLUE, None, window=WINDOW)
crate(268, 29, 2)
crate(270, 27, 3)
L.block(273, 11, 24, BLUE, TEAL_ROOF)
L.move('safed', 278, 24)
L.deco('painting', 282, 24)
L.deco('banner', 276, 24)
L.deco('poster', 288, G)

# --- 7. Bechehra on the scaffold; the climb to the portal ----------------------
L.move('main-trigger-2', 302, G)
L.move('garlic-rescue', 305, G)
L.move('main-decor-11', 309, G)
L.solid(308, 313, 28, 29, PLANK)
L.move('main-npc-2', 310, 28)
poles(307, 332, 8)
climb = [(315, 25, 3), (309, 22, 3), (315, 19, 3), (309, 16, 3), (315, 13, 3), (309, 10, 3)]
for c, r, w in climb:
    L.plat(c, r, w, PLANK)
    L.brushes(c, r, 2, lift=4)
L.plat(316, 8, 12, PLANK)
L.move('portal-studio', 322, 8)
L.add('bubble', 326, 8, characterId='lomdi', lines=['Całe studio z góry. Jak makieta. Tylko nikt jej już nie kręci.'])
L.brushes(317, 8, 3, lift=4)
L.move('main-decor-12', 336, G)

# --- 8. a minaret of plywood: a vampire guards the onion -----------------------
L.move('main-vampling-2', 344, G)
L.house(358, 8, 15, YELLOW, RED_ROOF, window=LIT)
prop(351, 28, 3, RED)
prop(355, 25, 3, TEAL)
L.plat(358, 22, 8, PURPLE)                                   # the minaret's balcony
L.move('onion-tower', 362, 22)
L.vampire(372, G, [(384, G), (360, 22)], oid='main-vampire-2')
L.move('main-turpentine-1', 380, G)
L.move('main-easel-3', 388, G)
L.move('main-checkpoint-3', 391, G)

# --- 9. the canteen: Hulia on its terrace --------------------------------------
L.house(398, 14, 25, PINK, None, window=LIT, door=DOOR)
L.move('main-decor-13', 397, G)
crate(399, 29, 2)
L.plat(401, 27, 3, RED)                                      # an awning
L.plat(398, 24, 14, RED_ROOF)                                # the terrace
L.move('hulia', 405, 24)
L.deco('pots', 402, 24)
L.deco('desk', 409, 24)
L.person('vendor', 394, G, 'Czaj! Gorący! Ostatni ktoś pił go w osiemdziesiątym którymś.')

# --- 10. Zasadzka: the finale set, trap doors to the under-stage, a mother -----
L.house(418, 24, 16, YELLOW, RED_ROOF, window=LIT)
floor = L.trench(416, 420, GREY, GREY)
crate(420, 29, 3)
L.solid(423, 440, 27, G, RED)
floor2 = L.trench(443, 448, GREY, GREY)
crate(440, 29, 3)
L.add('vampireMother', 432, 27)
L.add('vampling', 427, 27)
L.vampire(436, 27, [(452, G), (425, 27)])
L.vampire(456, G, [(428, 27), (466, G)])
L.add('vampling', 462, G)
L.arc(415, G, 5)
L.arc(443, G, 5)
L.brushes(430, 27, 2, lift=24)
L.add('bubble', 445, floor2, characterId='lomdi', lines=['Zapadnia. Oczywiście, że zapadnia.'])
L.add('checkpoint', 474, G)

# --- 11. a street of plywood Mumbai: over the roofs ---------------------------
crate(480, 29, 2)
L.block(483, 8, 26, PINK, RED_ROOF, window=LIT)
L.block(494, 7, 24, BLUE, TEAL_ROOF, window=WINDOW)
L.block(504, 9, 26, YELLOW, RED_ROOF, window=LIT)
L.block(516, 7, 23, PINK, TEAL_ROOF, window=WINDOW)
L.block(526, 8, 25, BLUE, RED_ROOF, window=LIT)
crate(491, 29, 1)                                            # alleys: falling in means climbing out
crate(501, 29, 1)
crate(513, 29, 1)
crate(523, 28, 1)
L.add('turpentine', 492, G)
L.add('turpentine', 514, G)
L.add('vampling', 496, 24)
L.vampire(508, 26, [(519, 23), (486, 26)])
L.person('resident-3', 520, 23, 'Mam zagrać szczęście. Nie pamiętam, jak to szło.')
prop(500, 21, 3, RED, base=24)                               # a sign over the street
L.brushes(500, 21, 3, lift=4)
L.brushes(484, 26, 3, lift=4)
L.brushes(527, 25, 3, lift=4)
L.deco('poster', 538, G)
L.add('checkpoint', 544, G)

# --- 12. the way out: the director again -------------------------------------
floor = L.trench(550, 566, GREY, GREY)
prop(553, 29, 3, PLANK, base=floor)
prop(559, 28, 3, PLANK, base=floor)
L.add('vampling', 560, floor)
L.house(568, 30, 18, PINK, RED_ROOF, window=LIT, door=DOOR)
L.add('easel', 572, G)
L.deco('spotlight', 576, G)
L.move('main-trigger-3', 582, G)
L.move('director-end', 588, G)
L.move('main-decor-14', 592, G)
L.deco('director-chair', 596, G)
L.move('main-finish-1', 602, G)

# --- props left lying around the lot -----------------------------------------
for name, c, r in [
    ('lantern', 29, 25), ('lamp', 168, G), ('director-chair', 199, 29), ('film-camera', 230, 29),
    ('clapper', 242, G), ('papers', 262, G), ('kiosk', 292, G), ('lantern', 298, G),
    ('film-camera', 331, G), ('poster', 340, G), ('charpai', 348, G), ('lantern', 359, 22),
    ('lantern', 365, 22), ('spotlight', 367, G), ('pots', 376, G), ('lamp', 384, G),
    ('papers', 451, G), ('stall-red', 466, G), ('banner', 478, G), ('parasol', 488, 26),
    ('diyas', 498, 24), ('pots', 505, 26), ('lantern', 532, 25), ('poster', 548, G), ('clapper', 567, G),
]:
    L.deco(name, c, r)

# --- the dressing room: a water tank of a film set, catwalks on ropes, the garlic in the rig ---
R = L.room('studio-room', 64, 18, ground=4)
g = R.G  # 14; the tanks are 2 deep
BRICK = 'wall-grey-brick'


def hung(c, r, w):
    """A plank hung on a rope from the ceiling."""
    R.plat(c, r, w, PLANK)
    R.backdrop(c + w // 2, c + w // 2 + 1, 2, r, PLANK)


R.ground(0, R.W, skin=PLANK)
R.solid(0, 2, 0, R.H, BRICK)
R.solid(62, 64, 0, R.H, BRICK)
R.solid(0, 64, 0, 2, BRICK)
R.backdrop(2, 62, 2, g, BRICK)
R.backdrop(2, 4, 2, g, PURPLE)                                # curtains at both ends
R.backdrop(60, 62, 2, g, PURPLE)
R.move('portal-studio-back', 4, g)
R.deco('desk', 8, g)
R.backdrop(8, 11, 8, 11, LIT)                                 # a mirror with bulbs
R.move('studio-room-decor-1', 13, 11)
R.deco('paper-tower', 14, g)
R.pool(16, 30)
hung(19, 12, 3)
hung(24, 11, 3)
for c, r in [(19, 12), (24, 11)]:
    R.brushes(c, r, 3, lift=4)
hung(33, 11, 3)                                               # up into the rig
hung(37, 8, 3)
hung(31, 5, 5)
R.move('garlic-room', 33, 5)
R.brushes(37, 8, 3, lift=4)
R.brushes(31, 5, 2, lift=4)
R.brushes(35, 5, 1, lift=4)
R.deco('curtain', 30, g)
R.pool(40, 52)
hung(43, 12, 2)
hung(47, 10, 2)
R.arc(43, 12, 2, 1)
R.arc(47, 10, 2, 1)
R.move('studio-room-decor-2', 53, g)
R.deco('director-chair', 55, g)
R.move('studio-room-book-1', 58, g)
R.move('studio-room-bubble-1', 58, g)
R.move('studio-room-bubble-2', 59, g)
R.deco('film-camera', 60, g)
for c in (22, 45):
    R.deco('spotlight', c, 6)
R.arc(16, g, 3, 2)
R.arc(27, g, 3, 2)
R.arc(40, g, 3, 2)
R.targets = ['garlic-room', 'studio-room-book-1']

L.run(['portal-studio', 'hulia', 'artist', 'safed', 'onion-tower', 'garlic-stage'])
