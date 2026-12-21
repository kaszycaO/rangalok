"""Difficulty profile of levels, read from public/levels/*.json, so it also measures levels edited by hand.

python3 tools/level-generator/profile.py                      # every level of the chapters, in a table
python3 tools/level-generator/profile.py lipnica wspolnota    # only these
python3 tools/level-generator/profile.py --chapter 2          # only the levels of chapter II
python3 tools/level-generator/profile.py --json lipnica       # all numbers of one level

Densities are per 100 columns, so levels of different widths compare.
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
LEVELS = os.path.join(HERE, '..', '..', 'public', 'levels')
TILE = 16
ENEMIES = ('vampling', 'vampire', 'vampireMother', 'waterVampire', 'lightVampire', 'hedgeVampire', 'clerkVampire',
           'batling', 'guardVampire', 'specialVampire')
# how much each enemy weighs in the difficulty, a Wampirek being 1
WEIGHT = {'vampling': 1, 'vampire': 2, 'vampireMother': 4, 'waterVampire': 1.5, 'lightVampire': 2, 'hedgeVampire': 2,
          'clerkVampire': 2.5, 'batling': 1.5, 'guardVampire': 2.5, 'specialVampire': 3}
VENDORS = ('cook', 'artist', 'gallerist')
WINDOW = 40  # columns of the densest stretch: about one screen


def load(level_id):
    return json.load(open(os.path.join(LEVELS, f'{level_id}.json')))


def chapters():
    return json.load(open(os.path.join(LEVELS, 'chapters.json')))['chapters']


def chapter_levels(number=None):
    out = []
    for i, ch in enumerate(chapters(), 1):
        if number and i != number:
            continue
        out += [l for l in ch.get('levels', []) if l not in out]
    return out


def surfaces(terrain):
    """Tiles she can stand on: solid with two free tiles above."""
    H = len(terrain)
    return {(c, r) for r in range(2, H) for c in range(len(terrain[0]))
            if terrain[r][c] == '#' and terrain[r - 1][c] == '.' and terrain[r - 2][c] == '.'}


def col(o):
    return int(o['x'] // TILE)


def profile(level):
    main = level['main']
    t = main['terrain']
    W, H = len(t[0]), len(t)
    objs = main['objects']
    kinds = {}
    for o in objs:
        kinds[o['type']] = kinds.get(o['type'], 0) + 1
    per100 = lambda n: round(n * 100 / W, 1)

    # holes: columns with no ground in the bottom row; a jump is needed where no surface at all is in reach
    bottom = t[H - 1]
    holes, run = [], 0
    for c in range(W + 1):
        if c < W and bottom[c] == '.':
            run += 1
        elif run:
            holes.append(run)
            run = 0
    spots = surfaces(t)
    cols_with_spot = {c for c, _ in spots}
    gaps, run = [], 0
    for c in range(W + 1):
        if c < W and c not in cols_with_spot:
            run += 1
        elif run:
            gaps.append(run)
            run = 0
    ground_row = max(r for c, r in spots) if spots else H
    heights = sorted({ground_row - r for c, r in spots})

    enemies = [o for o in objs if o['type'] in ENEMIES]
    weight = sum(WEIGHT[o['type']] for o in enemies)
    by_col = [0.0] * W
    for o in enemies:
        if 0 <= col(o) < W:
            by_col[col(o)] += WEIGHT[o['type']]
    peak = max((sum(by_col[c:c + WINDOW]) for c in range(max(W - WINDOW, 1))), default=0)

    def longest_without(types):
        marks = sorted({0, W} | {col(o) for o in objs if o['type'] in types})
        return max(b - a for a, b in zip(marks, marks[1:]))

    arenas = [o for o in objs if o['type'] == 'arena']
    rooms = level.get('hiddenRooms', [])
    room_brushes = sum(1 for r in rooms for o in r['objects'] if o['type'] == 'brush')
    decor_ids = {o.get('decorId') for o in objs if o['type'] == 'decor'}
    return {
        'id': level['id'], 'theme': level.get('theme', '-'), 'night': bool(level.get('night')),
        'cols': W, 'rows': H,
        'enemies': len(enemies), 'enemy/100': per100(len(enemies)), 'weight/100': per100(weight),
        f'peak{WINDOW}': round(peak, 1),
        'enemy kinds': len({o['type'] for o in enemies}),
        'holes': len(holes), 'hole cols %': round(sum(holes) * 100 / W), 'widest hole': max(holes, default=0),
        'widest gap': max(gaps, default=0),
        'heights': len(heights), 'highest': max(heights, default=0),
        'brush/100': per100(kinds.get('brush', 0)), 'room brushes': room_brushes,
        'garlic': kinds.get('garlic', 0), 'onions': kinds.get('onion', 0),
        'no garlic for': longest_without({'garlic', 'start'}),
        'checkpoints': kinds.get('checkpoint', 0) + kinds.get('stop', 0),
        'checkpoint gap': longest_without({'checkpoint', 'stop', 'start', 'finish'}),
        'easels': kinds.get('easel', 0), 'turpentine': kinds.get('turpentine', 0),
        'grey blocks': kinds.get('greyBlock', 0) + kinds.get('dybukBlock', 0),
        'portals': kinds.get('portal', 0), 'rooms': len(rooms),
        'vendors': sum(kinds.get(k, 0) for k in VENDORS), 'hunters': kinds.get('hunter', 0),
        'candles': kinds.get('candle', 0), 'npcs': kinds.get('npc', 0), 'books': kinds.get('book', 0),
        'decor/100': per100(kinds.get('decor', 0)), 'decor kinds': len(decor_ids),
        'arena': ', '.join(f"{a.get('hits', '?')} hits x{a.get('pace', 1)}" for a in arenas) or '-',
    }


COLUMNS = ['cols', 'enemy/100', 'weight/100', f'peak{WINDOW}', 'enemy kinds', 'hole cols %', 'widest gap', 'highest',
           'brush/100', 'garlic', 'onions', 'no garlic for', 'checkpoints', 'checkpoint gap', 'easels', 'turpentine',
           'grey blocks', 'portals', 'vendors', 'decor/100', 'decor kinds', 'arena']
HEAD = ['cols', 'en/100', 'wt/100', 'peak', 'kinds', 'hole%', 'gap', 'high', 'br/100', 'garl', 'onion', 'noGarl',
        'chk', 'chkGap', 'easel', 'turp', 'grey', 'port', 'vend', 'dec/100', 'decK', 'arena']


def table(rows):
    w = max(len(r['id']) for r in rows)
    lines = [' ' * w + '  ' + ' '.join(f'{h:>7}' for h in HEAD)]
    for r in rows:
        lines.append(f"{r['id']:<{w}}  " + ' '.join(f'{str(r[c]):>7}' for c in COLUMNS))
    return '\n'.join(lines)


LEGEND = f"""en/100, wt/100: enemies and their weight per 100 columns (Wampirek 1, Wampir 2, Służby specjalne 3, Matka 4)
peak: the heaviest {WINDOW} columns (a Zasadzka); gap: the widest stretch with nothing to stand on; high: the highest surface over the ground
noGarl: the longest stretch without garlic; chkGap: the longest stretch without a checkpoint; vend: Hulia, artist, Safed"""


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--chapter' in sys.argv:
        ids = chapter_levels(int(args.pop(0)))
    else:
        ids = args or chapter_levels()
    rows = [profile(load(i)) for i in ids]
    if '--json' in sys.argv:
        print(json.dumps(rows, ensure_ascii=False, indent=1))
    else:
        print(table(rows))
        print()
        print(LEGEND)
