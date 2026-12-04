"""Ogrody: the palace gardens at night. Pavilions, hedges, sunken parterres and pools with no water left."""
import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('ogrody', 704, 28)
G = L.G  # 23, the floor of a sunken garden is row 27
HEDGE, WATER, MARBLE, ROOF, OPEN, PLANK = 'hedge', 'water', 'wall-marble', 'roof-grey', 'opening', 'planks'
SAND, LIT, TEAL = 'wall-sandstone', 'window-lit', 'cloth-teal'


def pavilion(c0, w, top, base=None):
    """A marble pavilion behind: a grey roof and rows of open arches."""
    L.house(c0, w, top, MARBLE, ROOF, window=OPEN, base=base, step=5, first=2)


def arcade(c0, c1, top):
    """A sandstone garden wall with tall arches and a hedge grown over it."""
    L.backdrop(c0, c1, top, G, SAND)
    L.backdrop(c0, c1, top - 1, top, HEDGE)
    for c in range(c0 + 1, c1 - 2, 4):
        L.backdrop(c, c + 2, G - 4, G, OPEN)


def pillars(spots, floor, skin=HEDGE):
    """Hedges grown up from the bottom of the pond: solid down to it."""
    for c, r, w in spots:
        L.solid(c, c + w, r, floor, skin)


def stems(spots, floor, skin=HEDGE):
    """Clipped hedges (or urns of marble) on thin stems: over them by jumping, under them on foot."""
    for c, r, w in spots:
        L.solid(c, c + w, r, r + 2, skin)
        L.backdrop(c + w // 2, c + w // 2 + 1, r + 2, floor, PLANK)


def decor(items):
    for name, c, r in items:
        L.deco(name, c, r)


L.ground(0, L.W)

# --- 0. behind the start: up the hedges to the portal ---------------------------
L.backdrop(0, 34, 16, G, HEDGE)                              # a tall hedge
arcade(0, 34, 17)
pavilion(36, 22, 5)                                          # the pavilion of the view
climb = [(64, 20, 3), (58, 17, 3), (64, 14, 3), (58, 11, 3)]
for c, r, w in climb:
    L.plat(c, r, w, HEDGE)
    L.brushes(c, r, 2, lift=4)
L.plat(40, 9, 15, MARBLE)                                    # its balcony
L.move('portal-garden', 44, 9)
L.move('main-decor-11', 49, 9)
L.brushes(51, 9, 3, lift=4)
L.person('resident-1', 41, 9, 'Też weszłaś dla widoku? Siedzę tu od wczoraj. Stąd jeszcze widać kolory.')
decor([('urn', 54, 9), ('fountain', 6, G), ('topiary', 14, G), ('bench', 22, G), ('lamp', 27, G),
       ('topiary', 31, G), ('urn', 37, G), ('statue', 46, G), ('urn', 57, G), ('lamp', 70, G),
       ('lantern', 62, 9), ('marigolds', 73, G)])
L.brushes(18, G, 3, lift=4)

# --- 1. the start, on the lawn by the gate of the gardens ----------------------
arcade(76, 108, 16)
L.move('main-start-1', 82, G)
L.move('main-bubble-1', 84, G)
L.move('main-decor-1', 87, G)
L.move('garlic-dadi', 92, G)
L.move('main-decor-2', 96, G)
decor([('lamp', 79, G), ('bench', 99, G), ('lamp', 103, G)])

# --- 2. a sunken parterre: hedges over a dry floor, a vampire among them -------
floor = L.trench(108, 140, MARBLE, SAND)
stems([(112, 22, 3), (118, 21, 3), (124, 22, 3), (130, 20, 3), (136, 22, 2)], floor)
L.vampire(131, 20, [(146, G), (119, 21)], oid='main-vampire-1')
for c, r in [(112, 22), (118, 21), (124, 22)]:
    L.brushes(c, r, 3, lift=4)
L.person('resident-2', 128, floor, 'Podlewam. Nie wiem po co. Nic tu już nie rośnie.')
decor([('urn', 116, floor), ('marigolds', 121, floor), ('urn', 134, floor)])
L.add('bubble', 139, floor, characterId='lomdi', lines=['Ogród bez kwiatów. Ktoś zjadł nawet zieleń z liści.'])
L.move('main-easel-1', 143, G)
L.move('main-decor-3', 147, G)
L.move('main-vampling-1', 153, G)
L.move('main-decor-4', 156, G)

# --- 3. Zasadzka: the fountain court, three vampires, channels on both sides ----
pavilion(160, 38, 15)
for c in (164, 194):
    L.deco('chhatri', c, 14)
L.ground(160, 164, 22, MARBLE)
L.hole(167, 171, WATER)
L.ground(174, 181, 21, MARBLE)
L.deco('fountain', 177, 21)
L.hole(184, 188, WATER)
L.ground(191, 196, 22, MARBLE)
L.vampire(165, G, [(190, G), (176, 21)])
L.vampire(189, G, [(164, G), (161, 22)])
L.vampire(179, 21, [(158, G), (193, 22)])
L.arc(166, G, 6)
L.arc(183, G, 6)
L.brushes(175, 21, 2, lift=28)
decor([('urn', 160, 22), ('urn', 195, 22), ('lantern', 172, 21), ('lantern', 182, 21)])
L.move('main-checkpoint-1', 202, G)

# --- 4. Wołodia in the rose garden; the artist up on its wall ------------------
L.backdrop(204, 240, 17, G, HEDGE)
for c in range(206, 226, 6):                                 # an arbour of roses that were red
    L.backdrop(c, c + 1, 16, G, PLANK)
L.backdrop(205, 226, 15, 16, PLANK)
L.move('main-trigger-1', 212, G)
L.move('main-npc-1', 216, G)
L.move('main-decor-5', 220, G)
L.solid(227, 229, 21, G, HEDGE)
L.block(230, 8, 19, SAND, HEDGE)                             # the garden wall
L.move('artist', 233, 19)
L.deco('painting', 236, 19)
L.brushes(227, 21, 2, lift=4)
decor([('bench', 207, G), ('marigolds', 224, G)])

# --- 5. Zasadzka: the hedge maze over the pond ----------------------------------
L.hole(240, 290, WATER)
L.backdrop(240, 290, 15, G, HEDGE)
for c in range(243, 288, 9):
    L.backdrop(c, c + 2, 18, G, OPEN)                        # ways through the maze
maze = [(240, 21, 4), (247, 20, 4), (254, 21, 3), (260, 19, 4), (267, 20, 3), (273, 21, 4), (280, 20, 4), (287, 21, 3)]
pillars(maze, L.H)
L.add('vampling', 248, 20)
L.add('vampling', 268, 20)
L.add('vampling', 281, 20)
L.move('garlic-maze', 261, 17, dx=8)
for c, r, w in maze[1:7]:
    L.brushes(c, r, 2, lift=4)
decor([('topiary', 241, 21), ('topiary', 288, 21)])

# --- 6. the mother on the lawn of the baradari -----------------------------------
pavilion(296, 30, 15)
L.deco('chhatri', 311, 14)
L.move('main-decor-6', 292, G)
L.move('main-turpentine-1', 296, G)
L.move('main-decor-8', 300, G)
L.ground(303, 307, 21, MARBLE)
L.move('main-vampireMother-1', 309, G)
L.move('main-decor-7', 313, G)
L.ground(316, 320, 21, MARBLE)
L.vampire(323, G, [(332, G), (317, 21)], oid='main-vampire-2')
L.move('main-decor-9', 328, G)
L.brushes(303, 21, 4, lift=4)
L.brushes(316, 21, 4, lift=4)
decor([('lantern', 305, 21), ('lantern', 318, 21), ('bench', 334, G)])
L.move('main-checkpoint-2', 338, G)

# --- 7. Hulia cooks on the balcony of the garden kitchen -----------------------
L.house(346, 12, 13, SAND, ROOF, window=LIT, door='door')
L.solid(342, 345, 21, G, HEDGE)
L.move('onion-hulia', 343, 21)
L.plat(345, 19, 11, TEAL)                                    # an awning to stand on
L.move('hulia', 351, 19)
decor([('pots', 347, 19), ('pots', 354, 19), ('lamp', 358, G)])

# --- 8. Zasadzka: the pergola, and no garlic left -------------------------------
for c in range(360, 424, 8):
    L.backdrop(c, c + 1, 16, G, PLANK)
L.backdrop(358, 424, 15, 16, PLANK)
L.backdrop(358, 424, 14, 15, HEDGE)                          # vines over the beams
for c, r in [(360, 20), (373, 18), (386, 20), (399, 18), (412, 20)]:
    L.plat(c, r, 10, PLANK)
for c in (364, 380, 392, 404, 418):
    L.add('turpentine', c, G)
L.add('vampling', 376, 18)
L.add('vampling', 402, 18)
L.move('main-vampling-2', 390, 20)
L.vampire(370, G, [(388, G), (378, 18)], oid='main-vampire-3')
L.vampire(410, G, [(398, G), (416, 20)])
L.brushes(374, 18, 3, lift=20)
L.brushes(400, 18, 3, lift=20)
decor([('lantern', 371, 17), ('lantern', 384, 17), ('lantern', 397, 17), ('lantern', 410, 17)])
L.add('checkpoint', 428, G)

# --- 9. Safed sells on the roof of a chhatri ------------------------------------
L.solid(432, 434, 21, G, HEDGE)
L.block(435, 9, 19, MARBLE, ROOF)
L.move('safed', 437, 19)
L.deco('painting', 442, 19)
L.move('main-decor-10', 447, G)
L.move('main-decor-12', 452, G)
decor([('urn', 445, G), ('topiary', 456, G)])

# --- 10. the terraces up to the palace, over a pool without water --------------
pavilion(470, 70, 9, base=17)
for c in (476, 500, 524):
    L.deco('chhatri', c, 8)
L.ground(462, 474, 21, MARBLE)
L.ground(474, 486, 19, MARBLE)
L.ground(486, 500, 17, MARBLE)
L.move('main-easel-2', 490, 17)
L.move('main-decor-13', 495, 17)
L.add('vampling', 498, 17)
L.clear(500, 528, 17, G)                                     # the pool
L.solid(500, 502, 19, G, MARBLE)                             # its steps, the way back up
L.solid(502, 504, 21, G, MARBLE)
L.backdrop(500, 528, 17, G, SAND)
pools = [(504, 18, 2), (510, 17, 2), (516, 18, 2), (522, 17, 2)]
stems(pools, G, MARBLE)
for c, r, w in pools:
    L.brushes(c, r, 2, lift=4)
L.deco('fountain', 512, G)
L.person('resident-3', 520, G, 'Czekam, aż woda wróci. Obiecali na czwartek. Nie powiedzieli, w którym roku.')
L.ground(528, 540, 17, MARBLE)
L.vampire(532, 17, [(538, 17), (488, 17)], oid='main-vampire-4')
L.move('main-turpentine-2', 536, 17)
L.ground(540, 552, 19, MARBLE)
L.ground(552, 560, 21, MARBLE)
L.brushes(476, 19, 3, lift=4)
decor([('urn', 463, 21), ('lamp', 485, 19), ('urn', 529, 17), ('lamp', 541, 19), ('statue', 556, 21)])
L.add('checkpoint', 566, G)

# --- 11. the last lawn: a rose parterre sunk below it ---------------------------
arcade(568, 590, 17)
L.deco('topiary', 573, G)
L.add('vampling', 582, G)
floor = L.trench(590, 626, MARBLE, SAND)
roses = [(594, 22, 3), (600, 20, 3), (606, 21, 3), (612, 19, 3), (618, 21, 4)]
stems(roses, floor)
L.add('vampling', 613, 19)
for c, r, w in roses:
    L.brushes(c, r, 2, lift=4)
decor([('marigolds', 597, floor), ('urn', 610, floor), ('marigolds', 616, floor)])
L.add('bubble', 604, floor, characterId='lomdi', lines=['Różanka. Same łodygi. Pałac musi być blisko.'])
L.deco('statue', 629, G)
L.add('turpentine', 634, G)
L.ground(638, 645, 21, HEDGE)
L.brushes(639, 21, 5, lift=4)

# --- 12. the palace gate: Dadi stops here --------------------------------------
L.house(652, 52, 9, MARBLE, ROOF, window=LIT, step=6, first=2)
for c in (658, 678, 698):
    L.deco('chhatri', c, 8)
L.move('main-checkpoint-3', 650, G)
L.move('main-decor-14', 657, G)
L.deco('lamp', 664, G)
L.move('main-trigger-2', 670, G)
L.move('dadi-gate', 676, G)
L.deco('lamp', 683, G)
L.move('main-decor-15', 688, G)
L.move('main-finish-1', 696, G)
decor([('urn', 693, G), ('banner', 700, G)])

# --- the archive of petitions: tall shelves to the onion, a fountain that leaks ---------
R = L.room('garden-room', 56, 24, ground=4)
g = R.G  # 20
R.ground(0, R.W, skin=MARBLE)
R.solid(0, 2, 0, R.H, MARBLE)
R.solid(54, 56, 0, R.H, MARBLE)
R.solid(0, 56, 0, 2, MARBLE)
R.backdrop(2, 54, 2, g, MARBLE)
for r in range(6, g, 4):
    R.backdrop(2, 54, r, r + 1, PLANK)                        # shelves of papers all the way up
R.move('portal-garden-back', 4, g)
R.move('garden-room-decor-1', 7, g)
R.deco('paper-tower', 10, g)
R.pool(12, 22)
R.plat(15, 18, 2, PLANK)
R.plat(19, 17, 2, PLANK)
R.brushes(15, 18, 2, lift=4)
R.brushes(19, 17, 2, lift=4)
R.deco('fountain', 23, g)
for c, r, w in [(28, 17, 3), (34, 14, 3), (28, 11, 3), (34, 8, 3), (28, 5, 4)]:
    R.plat(c, r, w, PLANK)
    R.backdrop(c, c + 1, r + 1, g, PLANK)
    R.backdrop(c + w - 1, c + w, r + 1, g, PLANK)
for c, r in [(28, 17), (34, 14), (28, 11), (34, 8)]:
    R.brushes(c, r, 2, lift=4)
R.move('onion-garden', 30, 5)
R.deco('papers', 35, 8)
R.deco('papers', 29, 11)
R.deco('desk', 37, g)
R.pool(40, 48)
R.plat(43, 18, 2, PLANK)
R.arc(42, 18, 4, 1)
R.move('garden-room-decor-2', 48, g)
R.move('garden-room-book-1', 50, g)
R.move('garden-room-bubble-1', 50, g)
R.move('garden-room-bubble-2', 51, g)
R.move('garden-room-decor-3', 52, g)
R.deco('lamp', 26, g)
R.arc(12, g, 3, 2)
R.arc(45, g, 3, 2)
R.brushes(31, 5, 1, lift=4)
R.brushes(36, 14, 1, lift=4)
R.brushes(30, 11, 1, lift=4)
R.targets = ['onion-garden', 'garden-room-book-1']

L.run(['portal-garden', 'hulia', 'artist', 'safed', 'main-decor-11'])
