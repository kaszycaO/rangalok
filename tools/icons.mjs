// Draws the small pictures that each stand for one thing (docs/Menu-UI.md, "Ikony"): an icon for every Ulepszenie of
// Fale, for every kind of Elitarny, for the canvases of the Artysta and the groups of Osiągnięcia, in
// public/assets/ui; and the little things of the board drawn at their own size, in public/assets/sprites.
//
//   node tools/icons.mjs [--preview file.png] [--dry]
import { writeFileSync } from 'node:fs';
import { draw, encode, fill, image } from './png.mjs';

const C = {
  k: '#1b0b1e', w: '#fff8e6', W: '#ffffff', s: '#c9c3d6', S: '#8a86a0', y: '#fdb51e', Y: '#ffe07a', o: '#ff8a3d', r: '#ff4f6d', R: '#c2203c', p: '#ff8ac0', P: '#ff4f8b',
  g: '#6ac86a', G: '#3a8a4a', b: '#4da3ff', B: '#2a66c8', c: '#8fe0ff', v: '#a98bff', V: '#6a4ab8', n: '#8a5a30', N: '#5a3620', t: '#e0a058', l: '#f7dca4', m: '#8fe0b0',
};

/** Without the outline, which is added round them. */
const ICONS = {
  // Ulepszenia: the three colours, then the Oddech, Ząbki, help for friends, helpers, passive ones, Klątwy.
  'up-red': ['.......rr', '.r....rrr', 'rr.r.rrrR', '.r..rrrrR', '...rrrrR.', 'r.rrrrR..', 'rrrrrR...', '.rrrR....', '..rR.....'],
  'up-yellow': ['....y....', '...yYy...', '..yYyyy..', '.yyyyyyy.', '...yyy...', '...ooo...', '.........', '.yy.y.yy.', '..ooooo..'],
  'up-blue': ['..bbbbb..', '.b.....b.', 'b..ccc..b', 'b.c...c.b', 'b.c.W.c.b', 'b.c...c.b', 'b..ccc..b', '.b.....b.', '..BB.BB..'],
  'up-far': ['.........', '......g..', '......gg.', 'mmmmmmggg', 'mmmmmmggG', '......gG.', '......G..', '.........'],
  'up-wide': ['......gg.', '....gggG.', '..ggg....', 'mmg......', 'mm.gggggG', 'mmg......', '..ggg....', '....gggG.', '......gG.'],
  'up-long': ['.wwwwwww.', '..ggggg..', '..ggggg..', '...ggg...', '....g....', '...w.w...', '..w.g.w..', '..wgggw..', '.wwwwwww.'],
  'up-dragon': ['.G.......', '.GGgg....', 'GgWkgg...', 'Ggggggg..', 'GGgggkg..', '.GGww..oy', '.GGgg.oyY', 'GGGgggroy', 'GGGG...ro'],
  'up-push': ['m..g...VV', 'mm.gg..VV', '.mmggg.vV', '.mmgggg.v', '.mmgggg.v', '.mmggg.vV', 'mm.gg..VV', 'm..g...VV'],
  'up-cloud': ['...mmm...', '..mwwmm..', '.mwmmmmm.', 'mmmmmmmmg', 'mmmmmmmgg', '.ggggggg.', '..G...G..', '....G....'],
  'up-mask': ['.........', 'SSSSSSSSS', 'SssSSSssS', 'SkksSskkS', 'SssSSSssS', '.SSSkSSS.', '..SkkkS..', '...SSS...', '....S....'],
  'up-cloves': ['.....n...', '....nl...', '...lww...', '..lwwwl..', '.lwwwww..', '.lwwwwl..', '.slwwwl..', '..ssll...'],
  'up-series': ['.ww...ww.', 'wwl..wwl.', 'lls..lls.', '....ww...', '...wwl...', '...lls...', '.ww...ww.', 'wwl..wwl.', 'lls..lls.'],
  'up-ricochet': ['ww......S', 'wwl.....S', '.l.y....S', '....y...S', '.....y.yS', '......y.S', '.....y.yS', '...y....S', '.y......S'],
  'up-splash': ['y...w...y', '.w.....w.', '...www...', '..wwlww..', 'w.wlll.ww', '..wwlww..', '...www...', '.w.....w.', 'y...w...y'],
  'up-mine': ['....r....', '....s....', '...www...', '..wwwww..', '.wwlwwww.', '.wlwwwwl.', 'nnnnnnnnn', '.N.N.N.N.'],
  'up-quickHands': ['.t.t.t...', '.t.t.t...', '.t.t.t..y', '.tttttt.y', '.tttttt..', 'ttttttt.y', '.tttttt..', '..tttt...', '..PPPP...'],
  'up-garlicGift': ['....n....', '...lwl...', '..lwwwl..', '..lwwwl..', 'PPPPyPPPP', 'PPPPyPPPP', '.RRRyRRR.', '.RRRyRRR.', '.RRRyRRR.'],
  'up-warmSoup': ['..s..s...', '.s..s..s.', '..s..s...', '.........', 'ooooooooo', 'oYooyooYo', 'BBBBBBBBB', '.BBBBBBB.', '..BBBBB..'],
  'up-dadiShout': ['.sss....y', 'sssss.y..', 'sttts...y', 'tktkt.y..', 'ttttt..yy', 'ttkkt.y..', 'ttttt...y', '.ttt..y..', 'PPPPP...y'],
  'up-wreath': ['..gwwwg..', '.gw...wg.', 'gw.....wg', 'ww.....ww', 'ww.....ww', 'gw.....wg', '.gwwPwwg.', '...PPP...', '..P...P..'],
  'up-diya': ['....y....', '...yY....', '...oYy...', '...oyo...', '....o....', 'nn..k..nn', 'ntttttttn', '.nttttnn.', '..NNNNN..'],
  'up-strongHeart': ['.rr...rr.', 'rpprrrrrr', 'rprrWrrrr', 'rrrrWrrrr', 'rrWWWWWrR', '.rrrWrrR.', '..rrWrR..', '...rrR...', '....R....'],
  'up-lightFeet': ['..ww.....', '.wwwPPP..', 'wwwwPPP..', '.sswPPP..', '....PPPP.', '....PPPPP', '...PPPPPP', '...kkkkkk'],
  'up-spring': ['....m....', '...mmm...', '..mmmmm..', '....m....', '.sssssss.', '.S.....s.', '.sssssss.', '.S.....s.', '.sssssss.'],
  'up-huntress': ['.rrrrr...', 'rwwwwwr..', 'rwkwkwr.y', 'rwwwwwryY', 'rwkWkwr.y', 'rwwwwwr..', '.rrrrr...', '......nn.', '.......nn'],
  'up-stock': ['..n...n..', '.NNNNNNN.', 'nnwwnwwnn', 'nwwwwwwwn', 'nnwwnwwnn', 'nttttttNn', 'nttttttNn', 'nnnnnnnnn', '.NNNNNNN.'],
  'up-fragile': ['.vv...vv.', 'vvvkvvvvv', 'vvkkvvvvv', 'vvvkkvvvv', 'vvvvkvvvV', '.vvkkvvV.', '..vkvvV..', '...kvV...', '....V....'],
  'up-noGarlic': ['r...n...r', '.r.lwl.r.', '..rwwwr..', '.lwrwrwl.', '.wwwrwww.', '.wwrwrwl.', '.srwwwrl.', '.r.lll.r.', 'r.......r'],
  'up-magnet': ['ss.....ss', 'WW.....WW', 'vv.....vv', 'vv.....vv', 'vv.....vv', 'vvv...vvV', '.vvvvvvV.', '..vvvVV..'],
  'up-hurry': ['...vvv...', '....v..v.', '..vvvvv..', '.vWWkWWv.', 'vWWWkWWWv', 'vWWWkkWWv', 'vWWWWWWWv', '.vWWWWWv.', '..vvvvv..'],
  // A Brama at the edge of the screen; what is locked.
  lock: ['..sssss..', '.ss...ss.', '.s.....s.', '.s.....s.', 'yyyyyyyyy', 'yYYyyyyyo', 'yyyykyyyo', 'yyyykyyyo', 'ooooooooo'],
  gate: ['..ccccc..', '.cSSSSSc.', 'cSyyyyySc', 'cSyYYYySc', 'cSyYWYySc', 'cSyYWYySc', 'cSyYWYySc', 'cSyYWYySc', 'cSyYWYySc'],
  book: ['.........', 'PPPP.PPPP', 'PwwwPwwwP', 'PwSwPwSwP', 'PwwwPwwwP', 'PwSwPwSwP', 'PwwwPwwwP', 'PPPPPPPPP', '.RRR.RRR.'],
  // What the Artysta keeps under the cloth: the roll to draw, an empty one, a trifle.
  canvas: ['nnnnnnnnn', '.lwwwwwl.', '.lwwwwwl.', '.lwwwwwl.', '.lwPPwwl.', '.lwwwwwl.', '.lwwwwwl.', 'lllllllll', 'tssssssst'],
  'canvas-empty': ['nnnnnnnnn', 'nwwwwwwwn', 'nwwwwwwwn', 'nwwwwwwwn', 'nwwwwwssn', 'nwwwwsssn', 'nnnnnnnnn', '..N...N..', '.N.....N.'],
  trinket: ['...yyy...', '..y...y..', '..y...y..', '..yy.yy..', '...ccc...', '..cWccb..', '..ccccb..', '..cccbb..', '...bbb...'],
  // Elitarne of both modes, each with the colour of its outline.
  'elite-armoured': ['bbbbbbbbb', 'bccccbbbb', 'bccccbbbb', 'bccccbbbb', 'bbbbbBBBb', 'bbbbbBBBb', '.bbbbBBb.', '..bbbBb..', '...bbb...'],
  'elite-fast': ['....yyyy.', '...yYyo..', '..yYyo...', '.yYyyyyy.', '....yyo..', '...yyo...', '..yyo....', '..yo.....', '.y.......'],
  'elite-smart': ['..vvvvv..', '.vWWWWWv.', 'vWWvvvWWv', 'vWvvkvvWv', 'vWvkkkvWv', 'vWvvkvvWv', 'vWWvvvWWv', '.vWWWWWv.', '..vvvvv..'],
  'elite-stubborn': ['.rr...rr.', 'rpprrrrrr', 'rprrrrrrr', 'rrrrrrrrr', 'rrrrrrrrR', '.rrrrrrR.', '..rrrrR..', '...rrR...', '....R....'],
  'elite-giant': ['....o....', '...ooo...', '..ooooo..', '.ooooooo.', '...ooo...', '...ooo...', '...ooo...', '...ooo...', '...nnn...'],
  'elite-bloodthirsty': ['....P....', '....P....', '...PPP...', '..PPPPP..', '.PpPPPPR.', '.PpPPPPR.', '.PpPPPPR.', '..PPPRR..', '...RRR...'],
  'elite-explosive': ['.....y.o.', '.....soy.', '....s..o.', '..ooooo..', '.oYoooor.', '.oYoooor.', '.ooooorr.', '.oooorrr.', '..rrrrr..'],
  'elite-grey': ['.sss..ss.', 's...ss..s', '.........', '..sss..s.', 'ss...ss..', '.........', '.sss..ss.', 's...ss..s'],
};

/** Of the board, at the size they are drawn in: a clove in the air, the Cebula over one who gets up, the "!". */
const SPRITES = {
  'clove-small': ['...n..', '..lw..', '.lwww.', '.lwwwl', '.slwl.'],
  'onion-small': ['...g.g...', '....g....', '...ttt...', '..tltto..', '.tlttoto.', '.tlttoto.', '.ttttoto.', '..tttoo..', '...nnn...'],
  'mark-warning': ['rrr', 'rpr', 'rpr', 'rpr', 'rrr', '.r.', '...', 'rrr', 'rrr'],
};

function iconOf(rows, name) {
  const [w, h] = [Math.max(...rows.map((row) => row.length)), rows.length];
  const at = (x, y) => (rows[y]?.[x] ?? '.') !== '.';
  const img = image(w + 2, h + 2);
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
    if (at(x, y)) {
      if (!C[rows[y][x]]) throw new Error(`${name}: no colour ${rows[y][x]}`);
      fill(img, C[rows[y][x]], x + 1, y + 1, 1, 1);
    } else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) fill(img, C.k, x + 1, y + 1, 1, 1);
  }
  return img;
}

const icons = Object.entries({ ...ICONS, ...SPRITES }).map(([id, rows]) => [id, iconOf(rows, id)]);
const preview = process.argv.indexOf('--preview');
if (preview > 0) {
  const all = image(10 * 13 * 8, Math.ceil(icons.length / 10) * 13 * 8);
  fill(all, '#3a2338');
  icons.forEach(([, icon], at) => draw(all, icon, ((at % 10) * 13 + 1) * 8, (Math.floor(at / 10) * 13 + 1) * 8, 0, 0, icon.width, icon.height, 8));
  writeFileSync(process.argv[preview + 1], encode(all));
}
if (!process.argv.includes('--dry')) {
  for (const [id, icon] of icons) writeFileSync(new URL(`../public/assets/${SPRITES[id] ? 'sprites' : 'ui'}/${id}.png`, import.meta.url), encode(icon));
  console.log(`zapisano ${icons.length} ikon`);
}
