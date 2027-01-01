// Draws the icons of the Emotki that come from the draw of the Sklep of Multiplayer (docs/Fale-multiplayer.md §20):
// public/assets/ui/emote-<id>.png, 11 x 11 at most with their outline.
//
//   node tools/emotes.mjs [--preview file.png] [--dry]
import { writeFileSync } from 'node:fs';
import { EXTRA_EMOTES } from '../src/sim/signals.ts';
import { draw, encode, fill, image } from './png.mjs';

const C = {
  k: '#1b0b1e', w: '#fff8e6', W: '#ffffff', s: '#c9c3d6', S: '#8a86a0', y: '#fdb51e', Y: '#ffe07a', o: '#ff8a3d', r: '#ff4f6d', R: '#c2203c', p: '#ff8ac0', P: '#ff4f8b',
  g: '#6ac86a', G: '#3a8a4a', b: '#4da3ff', B: '#2a66c8', c: '#8fe0ff', v: '#a98bff', V: '#6a4ab8', n: '#8a5a30', N: '#5a3620', t: '#e0a058', l: '#f7dca4', m: '#8fe0b0',
};
/** Without the outline, which is added round them. */
const FACE = ['..yyyyy..', '.yYYyyyy.', 'yYyyyyyyy', 'yyyyyyyyy', 'yyyyyyyyy', 'yyyyyyyyy', 'yyyyyyyyo', '.yyyyyoo.', '..ooooo..'];
const face = (rows) => FACE.map((row, y) => [...row].map((letter, x) => (rows[y]?.[x] ?? '.') === '.' ? letter : rows[y][x]).join(''));

const EMOTES = {
  love: face(['', '', '.rr...rr.', '.rrr.rrr.', '..r...r..', '.........', '.kkkkkkk.', '..krrrk..']),
  laugh: face(['', '', '.........', '.kkk.kkk.', 'c.......c', 'c.......c', '.kWWWWWk.', '..krrrk..']),
  cry: face(['', '', '.kk...kk.', '.........', '.kk...kk.', '.cc...cc.', '.cc.k.cc.', '.cckkkcc.', '..c...c..']),
  angry: ['..rrrrr..', '.rPPrrrr.', 'rkrrrrrkr', 'rrkrrrkrr', 'rWkrrrkWr', 'rrrrrrrrr', 'rrkkkkkrR', '.krrrrrk.', '..RRRRR..'],
  sleep: ['.....bbbb', '.......b.', '......b..', '.....bbbb', 'cccc.....', '...c.....', '..c..vvv.', '.c....v..', 'cccc.vvv.'],
  skull: ['..WWWWW..', '.WWWWWWW.', 'WWWWWWWWs', 'WkkWWkkWs', 'WkkWWkkWs', 'WWWWkWWWs', '.WWWWWWs.', '..WkWkW..', '..WkWks..'],
  fire: ['....r....', '...rr....', '...rrr.r.', '.r.rorrr.', '.rrroorrr', 'rrooyoorr', 'rooyYyoor', 'rooYWYoor', '.ryYWYyr.'],
  star: ['....Y....', '....Y....', '...YyY...', 'YYYyyyyyy', '.YyyyyyyO'.replace('O', 'o'), '..yyyyyo.', '..yyyyyo.', '.yyyo.yyo', '.yo....oo'],
  like: ['....tt...', '....tt...', '...ttt...', '...ttttt.', 'bbtttllll', 'bbttttttt', 'bbttlllll', 'bbttttttt', 'bb.tllll.'],
  no: ['rr.....rr', 'rrr...rrr', '.rrr.rrr.', '..rrrrr..', '...rrr...', '..rrrrr..', '.RRR.RRR.', 'RRR...RRR', 'RR.....RR'],
  what: ['..vvvvv..', '.vvvvvvv.', 'vvv..Vvv.', '......vv.', '....vvvV.', '...vvvV..', '...vv....', '.........', '...vv....'],
  chai: ['...s..s..', '..s..s...', '...s..s..', '.........', 'nnnnnnn..', 'wttttttww', 'wwwwwww.w', 'wwwwwwwww', '.wwwwws..'],
  toast: ['ttttttttt', 'tlllllllt', 'tlllllllt', '.tklllkt.', '.tlllllt.', '.tlkkklt.', '.tlllllt.', '.ttttttt.'],
  ghost: ['..WWWWW..', '.WWWWWWW.', 'WWWWWWWWs', 'WkkWWkkWs', 'WkkWWkkWs', 'WWWWWWWWs', 'WWWkkWWWs', 'WWWkkWWWs', 'W.WW.WW.s'],
  bat: ['V.......V', 'VV.V.V.VV', 'vVVVVVVVv', 'vVVrVrVVv', 'vVVVVVVVv', 'v.VWVWV.v', '...VVV...', '....V....'],
  queen: ['...y.y...', '..yyyyy..', '..NNNNN..', '.NNtttNN.', '.NtktktN.', '.NtttttN.', '.N.trt.N.', '..PPPPP..', '.PPyPyPP.'],
  party: ['r..y..b..', '..g..r..y', 'b....PP..', '..y.PPyP.', '.....yPP.', '.g..yPPyb', '...PPyP..', '..PyP..r.', '.PP...g..'],
  stink: ['..ggggg..', '.gmmgggg.', 'gmggggggG', 'gkkggkkgG', 'ggggggggG', 'gggkkkggG', '.gGgggGG.', '..G.g.G..', '....G....'],
  cool: face(['', '', '.........', 'kkkkkkkkk', '.kWk.kWk.', '.kkk.kkk.', '.......k.', '...kkkk..']),
  idea: ['...YYY...', '..YWYyY..', '.YWYyyyY.', '.YYyyyyY.', '.YyyyyyY.', '..YyyyY..', '...yyy...', '...sss...', '...SSS...'],
  wink: face(['', '', '.....kk..', '.kkk.kk..', '.....kk..', '.........', '.k....k..', '..kkkk...']),
  wow: face(['', '', '.WW...WW.', '.Wk...kW.', '.........', '...kkk...', '...krk...', '...kkk...']),
  tongue: face(['', '', '.kk...kk.', '.kk...kk.', '.........', '.kkkkkkk.', '....rrr..', '....rPr..', '.....r...']),
  starry: face(['', '..B...B..', '.BBB.BBB.', '..B...B..', '.........', '.kkkkkkk.', '..krrrk..', '...kkk...']),
  nerd: face(['', '', '.kkk.kkk.', 'kkWkkkWkk', '.kkk.kkk.', '.........', '.kkkkkkk.', '...WWW...']),
  shy: face(['', '', '.........', '.kk...kk.', '.........', 'PP.....PP', '...kkk...', '']),
  dizzy: face(['', '.yyyyyyy.', 'ykykykyky', 'yykyyykyy', 'ykykykyky', '.........', '..kk.kk..', '.k..k..k.']),
  cold: ['..ccccc..', '.cWWcccc.', 'cWccccccc', 'ckkccckkc', 'ccccccccc', 'ckWkWkWkc', 'cWkWkWkWb', '.cccccbb.', '..bbbbb..'],
  devil: ['r.......r', 'rrvvvvvrr', 'vvvvvvvvv', 'vkkvvvkkv', 'vvykvkyvv', 'vvvvvvvvV', 'vkWWWWWkV', '.vkkkkkV.', '..VVVVV..'],
  angel: ['..YYYYY..', '.........', '..yyyyy..', '.yyyyyyy.', 'yykkykkyy', 'yyyyyyyyy', 'yykyyykyo', '.yykkkyo.', '..ooooo..'],
  clown: ['..WWWWW..', 'rrWWWWWrr', 'rrbWWWbrr', 'rWkWWWkWr', '.WWrrrWW.', '.WWrrrWW.', '.rWWWWWr.', '.WrrrrrW.', '..sssss..'],
  robot: ['....r....', '....S....', '.sssssss.', '.sccsccs.', '.sbcsbcs.', 'SsssssssS', '.skWkWks.', '.SSSSSSS.', '..S...S..'],
  alien: ['..ggggg..', '.gmmgggg.', 'ggggggggg', 'gkkgggkkg', 'gkkkgkkkg', '.gkkgkkg.', '.ggggggG.', '..gkkkG..', '...GGG...'],
  poop: ['....n....', '...nnn...', '..ntnnN..', '..nnnnN..', '.nWknWkN.', '.nnnnnnN.', 'nnkkkkknN', 'nnnkkknnN', 'NNNNNNNNN'],
  pumpkin: ['....G....', '...GG....', '.oyoooyo.', 'ookoookoo', 'okkoookko', 'ooooooooo', 'okokokoko', 'ookkkkkoo', '.ooooooo.'],
  cat: ['S.......S', 'SpS...SpS', 'SSSSSSSSS', 'SggSSSggS', 'SgkSSSgkS', 'SSSSpSSSS', 'SSkSkSkSS', '.SSkSkSS.', '..SSSSS..'],
  broken: ['.rrr.rrr.', 'rPrr.rrrr', 'rPrrr.rrr', 'rrrr.rrrr', '.rrr.rrr.', '..rrr.r..', '...r.R...', '...rR....', '....R....'],
  hundred: ['.rrrrrrr.', 'rrrrrrrrr', 'WrWWWrWWW', 'WrWrWrWrW', 'WrWrWrWrW', 'WrWWWrWWW', 'rrrrrrrrr', 'rWWWWWWWr', '.RRRRRRR.'],
  bomb: ['......y..', '.....sor.', '....s....', '..SSSSS..', '.SWSSSSS.', '.SWSSSSS.', '.SSSSSSS.', '.SSSSSSS.', '..SSSSS..'],
  bolt: ['....yyyy.', '...yyyo..', '..yyyo...', '.yyyyyyy.', '....yyo..', '...yyo...', '..yyo....', '..yo.....', '.y.......'],
  coffin: ['...nnn...', '..nnnnn..', '.nnnynnn.', '.nnyyynn.', '.nnnynnn.', '..nnynn..', '..nnynn..', '..nnnnn..', '...NNN...'],
  stake: ['..ttttt..', '..lnnnN..', '..ltttn..', '..ltttn..', '..ltttn..', '..ltttn..', '...ltn...', '...ltn...', '....l....'],
  pizza: ['nnnnnnnnn', 'ttttttttt', 'yyyyyyyyy', 'yrryyyryy', '.rryyyyy.', '.yyyrryy.', '..yyrry..', '...yyy...', '....y....'],
  samosa: ['....t....', '...tlt...', '...tltt..', '..tllttt.', '..tltttt.', '.tlltttn.', '.tlttttnn', 'tttttttnn', 'ynynynyny'],
  trophy: ['.yyyyyyy.', 'yyYyyyyyy', 'y.Yyyyo.y', 'yyYyyyoyy', '..yyyyo..', '...yyo...', '....y....', '...nnn...', '..nnnnn..'],
  gift: ['..yy.yy..', '...yyy...', 'bbbbybbbb', 'bbbbybbbb', '.BBByBBB.', '.BBByBBB.', '.BBByBBB.', '.BBByBBB.'],
  eyes: ['.WW...WW.', 'WWWW.WWWW', 'WWWW.WWWW', 'WkkW.WkkW', 'WkkW.WkkW', 'WkkW.WkkW', 'WWWW.WWWW', '.WW...WW.'],
  clock: ['..rrrrr..', '.rWWWWWr.', 'rWWWkWWWr', 'rWWWkWWWr', 'rWWWkkkWr', 'rWWWWWWWr', 'rWWWWWWWr', '.rWWWWWr.', '..RRRRR..'],
  moon: ['...YYYy..', '..YYy....', '.YYy...W.', '.YYy.....', '.YYy.....', '.YYyy...y', '..YYyyyy.', '...yyyy..'],
  sun: ['....o....', '.o.....o.', '...yyy...', '..yYyyy..', 'o.yyyyy.o', '..yyyyy..', '...yyy...', '.o.....o.', '....o....'],
};

const missing = Object.keys(EXTRA_EMOTES).filter((id) => !EMOTES[id]);
if (missing.length > 0) throw new Error(`Not drawn: ${missing.join(', ')}`);

function iconOf(rows) {
  const [w, h] = [Math.max(...rows.map((row) => row.length)), rows.length];
  const at = (x, y) => (rows[y]?.[x] ?? '.') !== '.';
  const img = image(w + 2, h + 2);
  for (let y = -1; y <= h; y++) for (let x = -1; x <= w; x++) {
    if (at(x, y)) fill(img, C[rows[y][x]], x + 1, y + 1, 1, 1);
    else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) fill(img, C.k, x + 1, y + 1, 1, 1);
  }
  return img;
}

const icons = Object.keys(EXTRA_EMOTES).map((id) => [id, iconOf(EMOTES[id])]);
const preview = process.argv.indexOf('--preview');
if (preview > 0) {
  const all = image(10 * 13 * 8, Math.ceil(icons.length / 10) * 13 * 8);
  fill(all, '#8fe0b0');
  icons.forEach(([, icon], at) => draw(all, icon, ((at % 10) * 13 + 1) * 8, (Math.floor(at / 10) * 13 + 1) * 8, 0, 0, icon.width, icon.height, 8));
  writeFileSync(process.argv[preview + 1], encode(all));
}
if (!process.argv.includes('--dry')) {
  for (const [id, icon] of icons) writeFileSync(new URL(`../public/assets/ui/emote-${id}.png`, import.meta.url), encode(icon));
  console.log(`zapisano ${icons.length} emotek`);
}
