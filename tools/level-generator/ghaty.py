"""Ghaty: a long morning by the river. Low and wide: stairs, boats, rooftops and one tower."""
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('ghaty', 712, 22)
G = L.G  # 17, the floor of a trench is row 21
SAND, PLANK, WATER, OPEN = 'wall-sandstone', 'planks', 'water', 'opening'
YELLOW, PINK, BLUE = 'wall-plaster-yellow', 'wall-plaster-pink', 'wall-plaster-blue'
RED_ROOF, TEAL_ROOF = 'roof-red', 'roof-teal'
RED, TEAL, PURPLE = 'cloth-red', 'cloth-teal', 'cloth-purple'


def steps(c0, heights, width=3, skin=SAND):
    """Ghat stairs: each step a block from its row to the bottom."""
    c = c0
    for r in heights:
        L.solid(c, c + width, r, L.H, skin)
        c += width
    return c


def boat(c, w=4, people=None):
    """A boat moored on the water: a plank deck at the water line."""
    L.plat(c, G, w, WATER)
    L.deco('boat', c + w // 2, G, dx=-8 if w % 2 == 0 else 0)


def stilts(c, r, w, floor):
    """A plank walk on poles over a dry ghat."""
    L.plat(c, r, w, PLANK)
    L.backdrop(c, c + 1, r + 1, floor, PLANK)
    L.backdrop(c + w - 1, c + w, r + 1, floor, PLANK)


def crate(c, r, w=2):
    L.solid(c, c + w, r, G, PLANK)


def river(c0, c1):
    L.hole(c0, c1, WATER)


L.ground(0, L.W)

# --- 1. the lane above the river: the start -----------------------------------
L.house(0, 12, 7, YELLOW, RED_ROOF, door='door')
L.house(26, 13, 6, SAND, RED_ROOF, window=OPEN, door='door')
L.move('main-start-1', 3, G)
L.move('main-bubble-1', 4, G)
L.deco('marigolds', 8, G)
L.deco('lantern', 6, 12)
L.move('garlic-dadi', 11, G)
L.deco('pots', 12, G)
# a pink house across the lane: over its roof or nowhere
crate(14, 15, 2)
L.block(16, 8, 13, PINK, TEAL_ROOF, window='window')
L.move('main-npc-1', 21, 13)          # a resident sits on the roof
L.move('main-bubble-2', 21, 13)
L.move('main-decor-1', 19, 13, dx=8)  # chhatri on the roof
L.brushes(17, 13, 2, lift=4)
L.plat(28, 13, 4, RED)                # an awning of the sandstone house
L.plat(34, 11, 3, TEAL)
L.brushes(34, 11, 3, lift=4)
L.deco('diyas', 30, G)
L.move('main-decor-2', 38, G)
L.deco('lamp', 42, G)

# --- 2. down the ghat to the boats --------------------------------------------
L.house(44, 10, 8, BLUE, TEAL_ROOF, door='door')
end = steps(46, [16, 15, 14])          # up to the top of the ghat, 46..54
L.solid(55, 62, 14, L.H, SAND)
L.move('onion-first', 58, 14)
L.move('main-decor-4', 56, 14)
L.move('main-decor-3', 60, 14, dx=8)  # a parasol over the onion
river(62, 92)
boat(65)
boat(73)
L.move('main-npc-2', 75, G)           # a resident who does not row
L.move('main-bubble-3', 75, G)
boat(81)
L.person('vendor', 82, G, 'Nagietki! Nikt nie kupuje, ale wiosłuję. Z przyzwyczajenia.')
L.arc(69, G, 4, 1)
L.arc(77, G, 4, 1)
steps(86, [16, 15], skin=SAND)        # the far bank, 86..91
L.solid(92, 96, 15, L.H, SAND)
L.ground(96, 100)
L.move('main-decor-5', 93, 15)
L.move('main-vampling-2', 104, G)
L.move('main-checkpoint-1', 101, G)

# --- 3. the artist's balcony and the lower ghat ------------------------------
L.house(106, 12, 7, PINK, RED_ROOF, door='door')
crate(108, 15, 2)
L.plat(111, 13, 5, PURPLE)            # the balcony
L.move('artist', 113, 13)
L.deco('painting', 115, 13)
L.move('main-decor-6', 120, G)        # parasol
floor = L.trench(124, 152, SAND, SAND)
for c, r in [(127, 15), (133, 14), (139, 15), (145, 14)]:
    stilts(c, r, 3, floor)
    L.brushes(c, r, 2, lift=4)
L.add('bubble', 135, floor, characterId='lomdi', lines=['Dobra. Jeszcze raz. Tym razem z godnością.'])
L.deco('boat', 140, floor, dx=-8)  # an old boat lies on the dry steps
L.move('main-decor-7', 156, G)
L.vampire(160, G, [(170, G), (145, 14)], oid='main-vampire-1')

# --- 4. Wolodia photographs the river -------------------------------------------
L.house(164, 12, 6, YELLOW, RED_ROOF)
crate(165, 15, 2)
L.plat(168, 13, 4, RED)
L.move('main-npc-3', 170, 13)         # a resident on a balcony
L.move('main-bubble-4', 170, 13)
L.move('main-decor-8', 178, G)        # chhatri
L.move('main-decor-9', 183, G)
L.move('main-trigger-1', 186, G)
L.move('main-npc-4', 190, G)
L.move('main-decor-10', 194, G)
L.move('main-turpentine-1', 199, G)
L.plat(200, 14, 3, TEAL)              # a washing line over the turpentine
L.move('main-turpentine-2', 204, G)
L.arc(198, G, 3, 1)
L.move('main-vampling-3', 209, G)
L.move('main-checkpoint-2', 212, G)

# --- 5. Hulia cooks on a roof -------------------------------------------------
L.house(218, 14, 12, BLUE, None, window='window', door='door')
crate(215, 15, 3)
L.plat(219, 12, 14, RED_ROOF)
L.move('hulia', 226, 12)
L.deco('pots', 223, 12)
L.deco('charpai', 230, 12)
L.deco('lantern', 220, 9)
L.brushes(221, 12, 2, lift=24)
L.deco('marigolds', 225, G)

# --- 6. Zasadzka: the great ghat, a mother on top ------------------------------
river(238, 241)
steps(241, [16, 15, 14, 13])           # 241..252
L.solid(253, 271, 12, L.H, SAND)       # the top terrace 253..270
L.house(257, 10, 6, SAND, RED_ROOF, window=OPEN)
steps(271, [13, 14, 15, 16])           # 271..282
river(283, 286)
L.add('vampireMother', 262, 12)
L.add('vampling', 268, 12)
L.vampire(246, 15, [(256, 12), (275, 14)])
L.vampire(278, 15, [(272, 13), (249, 14)])
L.deco('diyas', 255, 12)
L.deco('lantern', 254, 9)
L.deco('lantern', 269, 9)
L.brushes(255, 12, 3, lift=20)
L.brushes(266, 12, 3, lift=20)
L.add('checkpoint', 290, G)

# --- 7. Safed on a raft --------------------------------------------------------
river(296, 328)
boat(298)
L.plat(305, G, 10, WATER)              # boats tied together
L.deco('boat', 307, G, dx=-8)
L.deco('boat', 313, G, dx=-8)
L.move('safed', 310, G)
L.deco('parasol', 306, G, dx=8)
boat(318)
L.add('vampling', 319, G)
L.arc(301, G, 4, 1)
L.arc(314, G, 4, 1)
steps(322, [16, 15], width=3)          # 322..327
L.ground(328, 332, 15, SAND)
L.deco('marigolds', 329, 15)

# --- 8. Chotu draws rangoli ----------------------------------------------------
L.house(340, 16, 8, PINK, TEAL_ROOF, door='door')
L.move('main-trigger-2', 352, G)
L.move('main-decor-11', 357, G)
L.move('main-decor-12', 357, G)
L.move('chotu-ghat', 361, G)
L.move('main-decor-13', 365, G)
L.deco('lamp', 368, G)
L.add('checkpoint', 374, G)

# --- 9. the old tower: balconies up to the portal ------------------------------
L.house(375, 8, 7, YELLOW, RED_ROOF, door='door')       # a low house leaning on the tower
L.house(383, 23, 6, SAND, None, window=OPEN, step=5)  # the tower
L.plat(382, 5, 25, RED_ROOF)           # its roof
climb = [(378, 14, 3, RED), (384, 11, 3, TEAL), (378, 8, 3, PURPLE)]
for c, r, w, cloth in climb:
    L.plat(c, r, w, cloth)
    L.brushes(c, r, 2, lift=4)
L.move('portal-ghat', 394, 5)
L.move('main-decor-15', 389, 5)
L.add('bubble', 398, 5, characterId='lomdi', lines=['Stąd widać całe miasto. Szare jak zeszyt w kratkę.'])
L.brushes(397, 5, 3, lift=36)
L.house(408, 7, 9, PINK, TEAL_ROOF)   # the way down, over a pink house
L.plat(408, 9, 3, PURPLE)
L.plat(412, 13, 3, TEAL)
L.deco('lantern', 387, 15)
L.move('main-decor-14', 414, G)

# --- 10. a dry canal under the boats -------------------------------------------
L.house(418, 12, 7, YELLOW, RED_ROOF, door='door')
L.vampire(424, G, [(436, G), (418, G)], oid='main-vampire-2')
floor = L.trench(440, 472, SAND, SAND)
for c, r in [(443, 15), (449, 15), (455, 14), (461, 15), (467, 15)]:
    stilts(c, r, 3, floor)
L.deco('boat', 448, floor, dx=-8)
L.add('vampling', 450, floor)
L.person('resident-2', 462, floor, 'Tu na dole nikt mnie nie prosi o energię. Polecam.')
L.arc(446, 15, 3, 1)
L.arc(458, 14, 3, 1)
L.move('main-vampling-1', 478, G)
L.deco('chhatri', 484, G, dx=8)
L.move('main-checkpoint-3', 492, G)

# --- 11. over the roofs of the old town ----------------------------------------
crate(497, 15, 2)
L.block(500, 8, 13, YELLOW, RED_ROOF, window='window')
L.block(511, 7, 11, PINK, TEAL_ROOF, window='window')
L.block(522, 9, 13, BLUE, RED_ROOF, window='window')
L.block(535, 8, 14, SAND, RED_ROOF, window=OPEN)
crate(508, 15, 1)                      # alleys: falling in means climbing out
crate(521, 15, 1)
L.move('main-turpentine-3', 509, G)
L.add('turpentine', 532, G)
L.add('vampling', 513, 11)
L.vampire(525, 13, [(537, 14), (503, 13)])
L.plat(518, 8, 3, RED)                 # laundry high above the alley
L.brushes(518, 8, 3, lift=4)
L.brushes(501, 13, 3, lift=4)
L.brushes(536, 14, 3, lift=4)
L.deco('lantern', 520, G)
L.deco('pots', 513, 11)
L.deco('diyas', 539, 14)
L.add('checkpoint', 552, G)

# --- 12. the last boats ---------------------------------------------------------
L.house(556, 12, 8, PINK, RED_ROOF, door='door')
L.deco('lamp', 559, G)
river(572, 596)
boat(574)
L.add('vampling', 581, G)
boat(580, 5)
boat(589)
L.arc(577, G, 4, 1)
L.arc(585, G, 4, 1)
steps(596, [16, 15, 16], width=3)
L.deco('marigolds', 598, 15)
L.vampire(612, G, [(624, G), (600, 15)])
L.deco('parasol', 618, G, dx=8)
L.add('turpentine', 628, G)
L.arc(627, G, 3, 1)
L.add('checkpoint', 640, G)

# --- 13. the temple at the end: Chotu waves goodbye ----------------------------
L.house(648, 22, 7, SAND, RED_ROOF, window=OPEN, door='door')
L.deco('chhatri', 652, G, dx=8)
L.deco('diyas', 662, G)
L.deco('lantern', 650, 12)
L.deco('lantern', 668, 12)
L.deco('marigolds', 676, G)
L.move('main-trigger-3', 684, G)
L.move('chotu-end', 690, G)
L.move('main-decor-16', 694, G)
L.deco('lamp', 699, G)
L.move('main-finish-1', 704, G)

# --- the chamber under the temple: canals with boats, and the onion up the shelves ---
R = L.room('ghat-room', 64, 18, ground=5)
g = R.G  # 13; the canals are 3 deep, wade out at either end
R.ground(0, R.W, skin=SAND)
R.solid(0, 2, 0, R.H, SAND)
R.solid(62, 64, 0, R.H, SAND)
R.solid(0, 64, 0, 2, SAND)
R.backdrop(2, 62, 2, g, SAND)
R.backdrop(2, 62, 2, 3, RED)                                  # a festoon under the vault
for c in range(4, 60, 8):
    R.backdrop(c, c + 3, g - 5, g, OPEN)                      # niches for lamps
R.move('portal-ghat-back', 4, g)
R.move('ghat-room-decor-1', 8, g)
R.pool(11, 24, depth=3)
R.plat(15, g, 4, WATER)
R.deco('boat', 17, g)
R.brushes(15, g, 4, lift=4)
R.plat(27, 10, 3, PLANK)                                      # shelves of offerings up to the onion
R.plat(31, 7, 3, PLANK)
R.plat(26, 4, 4, PLANK)
for c, r in [(27, 10), (31, 7)]:
    R.backdrop(c + 1, c + 2, r + 1, g, PLANK)
    R.brushes(c, r, 3, lift=4)
R.move('onion-ghat', 28, 4)
R.deco('pots', 26, 4)
R.pool(35, 50, depth=3)
for c in (38, 44):
    R.plat(c, g, 4, WATER)
    R.deco('boat', c + 2, g)
R.arc(42, g, 2, 3)
R.arc(48, g, 2, 3)
R.brushes(38, g, 3, step=1, lift=40)
R.move('ghat-room-decor-3', 52, g)
R.move('ghat-room-book-1', 56, g)
R.move('ghat-room-bubble-1', 56, g)
R.move('ghat-room-bubble-2', 56, g)
R.move('ghat-room-decor-2', 58, g)
for c in (10, 22, 36, 54):
    R.deco('lantern', c, 7)
R.deco('marigolds', 32, g)
R.deco('pots', 60, g)
R.arc(20, g, 4, 2)
R.arc(11, g, 4, 2)
R.arc(35, g, 3, 2)
R.targets = ['onion-ghat', 'ghat-room-book-1']

L.run(['portal-ghat', 'hulia', 'artist', 'onion-first'])
