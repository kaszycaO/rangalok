import sys
sys.dont_write_bytecode = True
sys.path.insert(0, sys.path[0])
from kit import Level

L = Level('ghaty', 712, 22)
G = L.G  # 17
W = 'b'  # water behind holes
PL, SS = 'a', 'c'  # planks, sandstone


def steps(c0, heights, width=3, skin=SS):
    """Ghat stairs: each step a block from its row to the bottom."""
    c = c0
    for r in heights:
        L.solid(c, c + width, r, L.H, skin)
        c += width
    return c


L.ground(0, L.W)

# --- start: the river bank -------------------------------------------------
L.move('main-start-1', 3, G)
L.move('main-decor-1', 5, G)
L.move('main-bubble-1', 6, G)
L.move('garlic-dadi', 12, G)
L.move('main-decor-2', 13, G)
L.move('main-npc-1', 19, G)
L.move('main-bubble-2', 19, G)
L.move('main-decor-3', 22, G)
L.brushes(8, G, 3)

# first stairs, a resident sits on top
end = steps(26, [16, 15, 14, 14, 14, 15, 16])
L.move('main-npc-2', 35, 14)
L.move('main-bubble-3', 35, 14)
L.move('main-decor-4', 38, 14)
L.brushes(32, 14, 3, lift=8)

L.move('onion-first', 50, G)
L.move('main-decor-5', 52, G)
L.move('main-decor-6', 47, G)
L.hole(55, 58, W)
L.arc(54, G, 5)
L.move('main-vampling-2', 63, G)
L.move('main-checkpoint-1', 67, G)
L.move('artist', 71, G)
L.move('main-decor-7', 74, G)

# --- the river: stepping stones over water ---------------------------------
L.hole(79, 119, W)
stones = [(79, 15, 4), (85, 15, 3), (91, 14, 4), (98, 15, 3), (104, 14, 3), (110, 15, 4), (116, 15, 3)]
for c, r, w in stones:
    L.solid(c, c + w, r, L.H, SS)
L.backdrop(79, 119, G, L.H, W)
for c, r, w in stones[1:6]:
    L.brushes(c, r, min(w, 3), lift=4)
L.ground(119, 130, 15, SS)  # landing terrace

# --- vampire on the bank, Wolodia ------------------------------------------
L.vampire(134, G, [(146, G), (124, 15)], oid='main-vampire-1')
L.move('main-decor-8', 138, G)
L.move('main-npc-3', 150, G)
L.move('main-bubble-4', 150, G)
L.move('main-decor-9', 153, G)
L.move('main-trigger-1', 157, G)
L.move('main-npc-4', 161, G)
L.move('main-decor-10', 165, G)
L.move('main-turpentine-1', 172, G)
L.move('main-turpentine-2', 177, G)
L.arc(170, G, 4, 1)
L.arc(175, G, 4, 1)
L.move('main-vampling-3', 183, G)
L.move('main-checkpoint-2', 190, G)
L.move('hulia', 196, G)
L.add('decor', 200, G, decorId='diyas')

# --- Zasadzka: the great ghat, a mother on top -----------------------------
L.hole(208, 211, W)
end = steps(211, [16, 15, 14, 13])           # up to 223
L.solid(223, 241, 12, L.H, SS)               # top terrace 223..240
L.backdrop(227, 237, 5, 12, 'c')
L.backdrop(229, 231, 7, 10, 'd')
L.backdrop(233, 235, 7, 10, 'd')
steps(241, [13, 14, 15, 16])                  # down to 252
L.hole(253, 256, W)
L.add('vampireMother', 232, 12)
L.add('vampling', 238, 12)
L.vampire(216, 15, [(226, 12), (245, 14)])
L.vampire(248, 15, [(242, 13), (219, 14)])
L.brushes(225, 12, 3, lift=20)
L.brushes(237, 12, 3, lift=20)
L.add('checkpoint', 262, G)

# --- Safed on a terrace ----------------------------------------------------
L.ground(276, 300, 15, SS)
L.move('safed', 288, 15)
L.add('decor', 280, 15, decorId='parasol')
L.add('decor', 296, 15, decorId='marigolds')
L.brushes(284, 15, 3, lift=4)

# --- Chotu draws rangoli ---------------------------------------------------
L.move('main-trigger-2', 330, G)
L.move('main-decor-11', 336, G)
L.move('main-decor-12', 336, G)
L.move('chotu-ghat', 340, G)
L.move('main-decor-13', 345, G)
L.hole(352, 355, W)
L.add('checkpoint', 362, G)

# --- the old ghat tower: Wspinaczka to the portal ---------------------------
L.backdrop(374, 418, 3, G, 'c')
for c in range(377, 416, 6):
    for r in (5, 9, 13):
        L.backdrop(c, c + 2, r, r + 2, 'd')
climb = [(372, 14, 3), (377, 11, 2), (372, 8, 2), (377, 5, 2)]
for c, r, w in climb:
    L.plat(c, r, w, PL)
L.plat(383, 4, 10, PL)        # the top of the tower: the portal
L.move('portal-ghat', 389, 4)
L.move('main-decor-15', 385, 4)
L.brushes(377, 11, 2, lift=4)
L.brushes(372, 8, 2, lift=4)
L.brushes(390, 4, 3, lift=36)
# a lower plank to come down on
L.plat(396, 9, 3, PL)
L.plat(402, 13, 3, PL)
L.move('main-decor-14', 410, G)
L.vampire(424, G, [(436, G), (403, 13)], oid='main-vampire-2')
L.move('main-vampling-1', 446, G)
L.brushes(426, G, 4, lift=4)

# --- downstream: terraces and pools ---------------------------------------
L.ground(456, 470, 15, SS)
L.hole(470, 473, W)
L.ground(473, 486, 14, SS)
L.hole(486, 489, W)
L.ground(489, 500, 15, SS)
L.arc(469, 14, 4)
L.arc(485, 14, 5)
L.move('main-checkpoint-3', 508, G)
L.add('decor', 512, G, decorId='chhatri')
L.add('vampling', 524, G)
L.hole(532, 535, W)
steps(535, [16, 15, 14, 15, 16])
L.add('vampling', 542, 14)
L.brushes(541, 14, 3, lift=4)
L.hole(550, 552, W)
L.add('decor', 560, G, decorId='parasol')
L.move('main-turpentine-3', 568, G)
L.arc(566, G, 4, 1)
L.vampire(586, G, [(598, G), (576, G)])
L.add('decor', 592, G, decorId='marigolds')
L.hole(606, 609, W)
L.ground(609, 624, 15, SS)
L.brushes(612, 15, 4, lift=4)
L.add('turpentine', 628, G)
L.add('checkpoint', 640, G)

# --- the end: Chotu again -------------------------------------------------
L.add('decor', 652, G, decorId='parasol')
L.move('main-trigger-3', 684, G)
L.move('chotu-end', 690, G)
L.move('main-decor-16', 694, G)
L.move('main-finish-1', 704, G)

L.save()
print('brushes main', sum(1 for o in L.objs if o['type'] == 'brush'))
for p in L.check(climb_targets=['portal-ghat']):
    print('PROBLEM', p)
if '-v' in sys.argv:
    for a in range(0, L.W, 180):
        print(L.ascii(a, min(a + 180, L.W)))
