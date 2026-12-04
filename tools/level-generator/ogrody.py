import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('ogrody', 704, 28)
G = L.G  # 23
HEDGE, WATER, MARBLE, ROOF, OPEN, PLANK = 'a', 'b', 'c', 'd', 'e', 'f'


def pavilion(c0, c1, top):
    L.backdrop(c0, c1, top, G, MARBLE)
    L.backdrop(c0 - 1, c1 + 1, top - 1, top, ROOF)
    for c in range(c0 + 2, c1 - 1, 4):
        L.backdrop(c, c + 2, G - 4, G, OPEN)


L.ground(0, L.W)

# --- behind the start: hedges climbing to the portal ---------------------
pavilion(34, 58, 6)
for c, r, w in [(64, 20, 3), (58, 17, 3), (64, 14, 3), (58, 11, 3)]:
    L.plat(c, r, w, HEDGE)
L.plat(40, 9, 15, MARBLE)
L.move('portal-garden', 44, 9)
L.move('main-decor-11', 49, 9)
for c, r, w in [(64, 20, 3), (58, 17, 3), (64, 14, 3), (58, 11, 3)]:
    L.brushes(c, r, 2, lift=4)
L.brushes(50, 9, 3, lift=4)
L.add('decor', 20, G, decorId='topiary')
L.add('decor', 70, G, decorId='urn')
L.brushes(24, G, 3, lift=4)

# --- the start, in the middle of the lawn ---------------------------------
L.move('main-start-1', 82, G)
L.move('main-bubble-1', 84, G)
L.move('main-decor-1', 87, G)
L.move('garlic-dadi', 92, G)
L.move('main-decor-2', 96, G)

L.ground(104, 111, 21, MARBLE)
L.vampire(118, G, [(130, G), (107, 21)], oid='main-vampire-1')
L.move('main-decor-3', 124, G)
L.move('main-easel-1', 136, G)
L.move('main-decor-4', 142, G)
L.move('main-vampling-1', 146, G)
L.arc(134, G, 5)

# --- Zasadzka 1: the fountain court, three vampires ----------------------
L.ground(158, 162, 22, MARBLE)
L.ground(174, 181, 21, MARBLE)
L.ground(192, 196, 22, MARBLE)
L.add('decor', 177, 21, decorId='fountain')
L.vampire(167, G, [(186, G), (176, 21)])
L.vampire(186, G, [(166, G), (159, 22)])
L.vampire(179, 21, [(154, G), (193, 22)])
L.brushes(175, 21, 2, lift=28)
L.brushes(179, 21, 2, lift=28)
L.move('main-checkpoint-1', 202, G)

# --- Wolodia again, the artist -------------------------------------------
L.move('main-trigger-1', 212, G)
L.move('main-npc-1', 216, G)
L.move('main-decor-5', 221, G)
L.move('artist', 228, G)

# --- Zasadzka 2: the hedge maze over the pond, then the mother -----------
L.hole(240, 290, WATER)
pillars = [(240, 21, 4), (247, 20, 4), (254, 21, 3), (260, 19, 4), (267, 20, 3), (273, 21, 4), (280, 20, 4), (287, 21, 3)]
for c, r, w in pillars:
    L.solid(c, c + w, r, L.H, HEDGE)
L.add('vampling', 248, 20)
L.add('vampling', 268, 20)
L.add('vampling', 281, 20)
L.move('garlic-maze', 261, 17, dx=8)
for c, r, w in pillars[1:7]:
    L.brushes(c, r, 2, lift=4)
L.move('main-decor-6', 292, G)
L.move('main-turpentine-1', 296, G)
L.move('main-decor-8', 300, G)
L.move('main-vampireMother-1', 306, G)
L.move('main-decor-7', 312, G)
L.vampire(322, G, [(332, G), (314, G)], oid='main-vampire-2')
L.move('main-decor-9', 328, G)
L.move('main-checkpoint-2', 338, G)

# --- Hulia trades the onion ------------------------------------------------
L.move('onion-hulia', 344, G)
L.move('hulia', 350, G)

# --- Zasadzka 3: the pergola, no garlic left --------------------------------
for c in range(360, 424, 8):
    L.backdrop(c, c + 1, 18, G, PLANK)
L.plat(360, 20, 10, PLANK)
L.plat(373, 18, 10, PLANK)
L.plat(386, 20, 10, PLANK)
L.plat(399, 18, 10, PLANK)
L.plat(412, 20, 10, PLANK)
for c in (364, 380, 392, 404, 418):
    L.add('turpentine', c, G)
L.add('vampling', 376, 18)
L.add('vampling', 402, 18)
L.move('main-vampling-2', 390, 20)
L.vampire(370, G, [(388, G), (378, 18)], oid='main-vampire-3')
L.vampire(410, G, [(398, G), (416, 20)])
L.brushes(374, 18, 3, lift=20)
L.brushes(400, 18, 3, lift=20)
L.add('checkpoint', 432, G)

# --- Safed by the fountain ------------------------------------------------
L.move('safed', 440, G)
L.move('main-decor-10', 446, G)
L.move('main-decor-12', 452, G)

# --- the terraces up to the palace ------------------------------------------
pavilion(470, 500, 8)
L.ground(462, 474, 21, MARBLE)
L.ground(474, 486, 19, MARBLE)
L.ground(486, 540, 17, MARBLE)
L.move('main-easel-2', 494, 17)
L.move('main-decor-13', 500, 17)
L.add('vampling', 508, 17)
L.hole(512, 515, WATER)
L.vampire(526, 17, [(536, 17), (518, 17)], oid='main-vampire-4')
L.move('main-turpentine-2', 532, 17)
L.ground(540, 552, 19, MARBLE)
L.ground(552, 560, 21, MARBLE)
L.brushes(476, 19, 3, lift=4)
L.arc(511, 17, 5)
L.add('checkpoint', 566, G)

# --- the last lawn before the gate -----------------------------------------
L.add('decor', 574, G, decorId='topiary')
L.add('vampling', 586, G)
L.hole(594, 597, WATER)
L.arc(593, G, 5)
L.ground(602, 612, 21, HEDGE)
L.brushes(604, 21, 4, lift=4)
L.brushes(99, G, 3, lift=4)
L.brushes(490, 17, 3, lift=4)
L.add('vampling', 620, G)
L.add('decor', 630, G, decorId='statue')
L.add('turpentine', 638, G)
L.move('main-checkpoint-3', 650, G)
L.move('main-decor-14', 662, G)
L.move('main-trigger-2', 670, G)
L.move('dadi-gate', 676, G)
L.move('main-decor-15', 688, G)
L.move('main-finish-1', 696, G)

L.save()
print('brushes main', sum(1 for o in L.objs if o['type'] == 'brush'))
for p in L.check(climb_targets=['portal-garden']):
    print('PROBLEM', p)
if '-v' in sys.argv:
    for a in range(0, L.W, 180):
        print(L.ascii(a, min(a + 180, L.W)))
