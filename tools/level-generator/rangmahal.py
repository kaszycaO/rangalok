import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('rangmahal', 608, 36)
G = L.G  # 31
PLANK, RED, PURPLE, TEAL = 'e', 'd', 'f', 'g'


def crate(c, r, w, skin=PLANK):
    L.solid(c, c + w, r, G, skin)


def hangar(c0, c1, top, wall='h', roof='b'):
    L.backdrop(c0, c1, top, G, wall)
    L.backdrop(c0 - 1, c1 + 1, top - 1, top, roof)
    for c in range(c0 + 2, c1 - 2, 5):
        for r in range(top + 2, G - 3, 5):
            L.backdrop(c, c + 2, r, r + 2, 'k')


L.ground(0, L.W)

# --- the gate of the studio -------------------------------------------------
hangar(20, 60, 18, 'a', 'i')
L.move('main-start-1', 3, G)
L.move('main-bubble-1', 5, G)
L.move('main-decor-1', 8, G)
L.move('main-decor-2', 10, G)
L.move('garlic-dadi', 12, G)
L.move('main-decor-3', 16, G)

# props piled up: crates
crate(30, 29, 4)
crate(36, 28, 4)
crate(42, 29, 3)
L.brushes(36, 28, 4, lift=4)
L.move('main-vampling-1', 52, G)
L.hole(57, 60)
L.arc(56, G, 5)
L.move('main-easel-1', 66, G)

# --- the director's set ------------------------------------------------------
hangar(72, 98, 20)
L.move('main-decor-4', 71, G)
L.move('main-decor-5', 78, G)
L.move('main-trigger-1', 81, G)
L.move('main-decor-6', 84, G)
L.move('director-set', 85, G)
L.move('main-decor-7', 90, G)
L.move('main-checkpoint-1', 96, G)
L.move('artist', 100, G)

# --- Zasadzka 1: a set floor flooded with turpentine, vamplings on the props
crate(103, 30, 3)
L.solid(106, 110, 28, 29, PURPLE)
for c, r, w in [(113, 28, 3), (119, 27, 3), (125, 28, 3), (131, 27, 4), (138, 28, 3), (144, 27, 3), (150, 28, 3)]:
    L.plat(c, r, w, TEAL if r == 27 else PURPLE)
L.solid(156, 160, 28, 29, PURPLE)
crate(160, 30, 3)
for c in range(108, 160, 2):
    L.add('turpentine', c, G)
L.add('vampling', 120, 27)
L.add('vampling', 132, 27)
L.add('vampling', 145, 27)
L.vampire(151, 28, [(126, 28), (158, 28)])
for c in (110, 122, 135, 147):
    L.arc(c, 28, 3, 1)
L.add('checkpoint', 168, G)

# --- the stage: a mother between the curtains, garlic on the lighting rig ---
L.solid(174, 228, 29, G, RED)
L.backdrop(172, 230, 12, 29, 'f')
L.move('main-decor-8', 176, 29)
L.move('main-decor-9', 226, 29)
L.move('main-vampireMother-1', 202, 29)
# the rig: up from the left wing
L.plat(178, 26, 2, PLANK)
L.plat(182, 23, 2, PLANK)
L.plat(186, 20, 30, PLANK)
L.move('garlic-stage', 200, 20)
L.brushes(190, 20, 3, lift=4)
L.brushes(208, 20, 3, lift=4)
L.move('main-easel-2', 236, G)
L.vampire(244, G, [(254, G), (232, G)], oid='main-vampire-1')
L.move('main-decor-10', 250, G)
L.move('main-checkpoint-2', 258, G)
L.move('safed', 268, G)

# --- Bechehra on the scaffold; the climb to the portal ----------------------
L.move('main-trigger-2', 296, G)
L.move('garlic-rescue', 299, G)
L.move('main-decor-11', 303, G)
L.solid(302, 307, 28, 29, PLANK)
L.move('main-npc-2', 304, 28)
for c in range(301, 326, 6):
    L.backdrop(c, c + 1, 8, G, 'e')
climb = [(309, 25, 3), (303, 22, 3), (309, 19, 3), (303, 16, 3), (309, 13, 3), (303, 10, 3)]
for c, r, w in climb:
    L.plat(c, r, w, PLANK)
L.plat(310, 8, 12, PLANK)
L.move('portal-studio', 316, 8)
for c, r, w in climb:
    L.brushes(c, r, 2, lift=4)
L.brushes(311, 8, 3, lift=4)
L.brushes(319, 8, 2, lift=4)

# --- the tower set: a vampire guards the onion ------------------------------
L.move('main-decor-12', 332, G)
L.move('main-vampling-2', 342, G)
L.plat(352, 28, 3, PLANK)
L.plat(356, 25, 3, PLANK)
L.plat(360, 22, 7, 'a')
L.backdrop(360, 367, 15, 22, 'a')
L.backdrop(361, 363, 17, 19, 'c')
L.backdrop(364, 366, 17, 19, 'c')
L.backdrop(359, 368, 14, 15, 'i')
for c in (360, 366):
    L.backdrop(c, c + 1, 23, G, 'e')
L.move('onion-tower', 364, 22)
L.vampire(372, G, [(384, G), (361, 22)], oid='main-vampire-2')
L.move('main-turpentine-1', 380, G)
L.move('main-easel-3', 388, G)
L.move('main-checkpoint-3', 395, G)
L.move('main-decor-13', 399, G)
L.move('hulia', 403, G)

# --- Zasadzka 2: the finale set, trap doors and a mother on the podium ------
L.hole(410, 413)
crate(415, 29, 3)
L.solid(418, 436, 27, G, RED)
L.backdrop(418, 436, 18, 27, 'j')
L.backdrop(417, 437, 17, 18, 'i')
crate(436, 29, 2)
L.hole(440, 443)
L.add('vampireMother', 428, 27)
L.add('vampling', 422, 27)
L.vampire(432, 27, [(446, G), (420, 27)])
L.vampire(452, G, [(424, 27), (462, G)])
L.add('vampling', 458, G)
L.arc(409, G, 6)
L.arc(439, G, 6)
L.brushes(425, 27, 2, lift=24)
L.add('checkpoint', 476, G)

# --- the back lot: to the exit --------------------------------------------
hangar(486, 520, 19)
crate(492, 29, 4)
crate(498, 27, 4)
L.plat(504, 25, 4, TEAL)
crate(510, 28, 4)
L.brushes(498, 27, 4, lift=4)
L.brushes(504, 25, 4, lift=4)
L.add('vampling', 518, G)
L.hole(528, 531)
L.arc(527, G, 5)
L.add('decor', 540, G, decorId='poster')
L.add('easel', 548, G)
L.add('decor', 560, G, decorId='spotlight')
L.move('main-trigger-3', 582, G)
L.move('director-end', 588, G)
L.move('main-decor-14', 592, G)
L.move('main-finish-1', 600, G)

L.save()
print('brushes main', sum(1 for o in L.objs if o['type'] == 'brush'))
for p in L.check(climb_targets=['portal-studio', 'onion-tower', 'garlic-stage']):
    print('PROBLEM', p)
if '-v' in sys.argv:
    for a in range(0, L.W, 180):
        print(L.ascii(a, min(a + 180, L.W)))
