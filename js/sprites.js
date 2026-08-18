/* CALICO CARE - pixel sprite engine.
   Every cat is assembled into a character matrix each frame and then painted
   as square "pixels". Building a matrix instead of drawing shapes means the
   calico patches clip to the silhouette for free. */

const GRID_W = 32, GRID_H = 24;
const FEET_Y = 20;

const PALETTE = {
  W: '#f7f0e4',   // white fur
  s: '#ddcfba',   // shaded white
  S: '#bfae97',   // far-side limb, one step darker again
  O: '#e8862c',   // ginger patch
  o: '#c1671a',   // ginger shade
  K: '#42332c',   // black patch
  k: '#2b211c',   // black shade
  P: '#f2a4ae',   // nose, inner ear, paw pads
  G: '#8fd44a',   // green eye
  A: '#f5c53d',   // amber eye
  D: '#241a17',   // outline
  L: '#fffdf6',   // highlight
};

/* ---------- the two cats ----------
   Both calico, different patch maps so they are instantly tellable apart.
   Nala: bold ginger saddle, black mask over one ear, lean build, quick.
   Suki: heavier black patching, ginger cheek, rounder build, slow. */
const CATS = {
  nala: {
    id: 'nala',
    name: 'Nala',
    eye: 'G',
    build: { plump: 0, legLen: 4, bodyW: 14 },
    speed: 1.45,
    patches: [
      { x: 1, y: 2, w: 6, h: 5, c: 'K' },      // mask over the near ear
      { x: 11, y: 9, w: 7, h: 4, c: 'O' },     // saddle
      { x: 18, y: 10, w: 5, h: 5, c: 'K' },    // rump
      { x: 9, y: 14, w: 4, h: 3, c: 'O' },     // belly smudge
      { x: 4, y: 8, w: 3, h: 3, c: 'O' },      // cheek
    ],
    tailPatch: 'O',
  },
  suki: {
    id: 'suki',
    name: 'Suki',
    eye: 'A',
    build: { plump: 1, legLen: 3, bodyW: 16 },
    speed: 0.85,
    patches: [
      { x: 5, y: 2, w: 7, h: 6, c: 'K' },      // black crown over the far ear
      { x: 1, y: 8, w: 4, h: 4, c: 'O' },      // ginger cheek
      { x: 10, y: 9, w: 5, h: 5, c: 'K' },     // shoulder
      { x: 16, y: 9, w: 6, h: 4, c: 'O' },     // hip saddle
      { x: 21, y: 12, w: 4, h: 4, c: 'K' },    // rear
    ],
    tailPatch: 'K',
  },
};

/* ---------- poses ----------
   headDY / bodyDY shift the assembly, legs says what the legs are doing. */
const POSES = {
  stand:  { legs: 'full', eyes: 'open', tail: 'swish' },
  walk:   { legs: 'cycle', eyes: 'open', tail: 'swish' },
  sit:    { legs: 'sit', eyes: 'open', tail: 'curl', bodyDY: 1 },
  loaf:   { legs: 'tuck', eyes: 'half', tail: 'wrap', bodyDY: 3 },
  sleep:  { legs: 'tuck', eyes: 'closed', tail: 'wrap', bodyDY: 3 },
  eat:    { legs: 'full', eyes: 'half', tail: 'swish', headDY: 5, headDX: -1 },
  drink:  { legs: 'full', eyes: 'half', tail: 'still', headDY: 6, headDX: -1 },
  play:   { legs: 'crouch', eyes: 'wide', tail: 'up', bodyDY: 1, headDY: 1 },
  pounce: { legs: 'leap', eyes: 'wide', tail: 'up', bodyDY: -4, airborne: true },
  groom:  { legs: 'sit', eyes: 'closed', tail: 'curl', bodyDY: 1, headDY: 4, headDX: 4 },
  happy:  { legs: 'full', eyes: 'happy', tail: 'up' },
  sulk:   { legs: 'tuck', eyes: 'half', tail: 'wrap', bodyDY: 3 },
};

/* Tail shapes as [dx, dy, thickness] offsets from the tail base. Tapering to
   one pixel at the tip is what stops a tail looking like a plank. */
const TAIL_PATHS = {
  swish: [[1, -1, 2], [2, -3, 2], [4, -5, 2], [5, -7, 2], [6, -9, 2], [6, -11, 1], [5, -12, 1]],
  up:    [[1, -2, 2], [1, -5, 2], [2, -8, 2], [3, -11, 2], [3, -13, 1], [2, -15, 1], [1, -16, 1]],
  curl:  [[1, 1, 2], [2, 3, 2], [3, 4, 2], [3, 5, 2], [2, 6, 1], [0, 6, 1], [-2, 6, 1]],
  still: [[1, 0, 2], [3, -1, 2], [5, -2, 2], [7, -2, 2], [9, -3, 2], [10, -4, 1], [11, -5, 1]],
  wrap:  [[1, 0, 2], [3, 1, 2], [4, 3, 2], [3, 5, 2], [1, 6, 1], [-1, 6, 1], [-3, 6, 1]],
};

function blankMatrix() {
  const m = new Array(GRID_H);
  for (let y = 0; y < GRID_H; y++) m[y] = new Array(GRID_W).fill(null);
  return m;
}

function fill(m, x, y, w, h, c) {
  x = Math.round(x); y = Math.round(y);
  for (let j = y; j < y + h; j++) {
    if (j < 0 || j >= GRID_H) continue;
    for (let i = x; i < x + w; i++) {
      if (i < 0 || i >= GRID_W) continue;
      m[j][i] = c;
    }
  }
}

/* recolour only cells that already hold fur - this is what clips the patches */
function tint(m, x, y, w, h, c) {
  x = Math.round(x); y = Math.round(y);
  for (let j = y; j < y + h; j++) {
    if (j < 0 || j >= GRID_H) continue;
    for (let i = x; i < x + w; i++) {
      if (i < 0 || i >= GRID_W) continue;
      if (m[j][i]) m[j][i] = c;
    }
  }
}

const ROUND_HEAD = [3, 2, 1, 0, 0, 0, 1, 2, 3];

function buildCat(def, poseName, phase, t, override) {
  const pose = Object.assign({}, POSES[poseName] || POSES.stand, override || {});
  const b = def.build;
  const m = blankMatrix();

  const bodyDY = pose.bodyDY || 0;
  const legLen = pose.legs === 'tuck' ? 0
    : pose.legs === 'crouch' ? Math.max(1, b.legLen - 2)
    : pose.legs === 'leap' ? b.legLen + 1
    : b.legLen;

  const breath = poseName === 'sleep' && Math.sin(t * 1.1) > 0.4 ? 1 : 0;
  const bob = pose.legs === 'cycle' ? (Math.sin(phase * Math.PI * 4) > 0 ? 0 : 1) : 0;

  const bodyH = 6 + b.plump + breath;
  const bodyX = 9;
  const bodyW = b.bodyW;
  /* bodyDY lowers the body without ever pushing it through the floor */
  const sink = legLen > 0 ? Math.min(bodyDY, legLen - 1) : 0;
  const bodyBottom = FEET_Y - legLen + sink + bob;
  const bodyTop = bodyBottom - bodyH + 1;

  /* tail goes down first so the body sits in front of its base */
  const tailPath = TAIL_PATHS[pose.tail] || TAIL_PATHS.swish;
  const swish = Math.sin(t * 2.2 + phase * 4);
  const tailBaseX = bodyX + bodyW - 2;
  const tailBaseY = pose.tail === 'wrap' ? FEET_Y - 6
    : pose.tail === 'curl' ? bodyTop + 3
    : bodyTop + 2;
  const tailCells = [];
  for (let i = 0; i < tailPath.length; i++) {
    const seg = tailPath[i];
    const wag = (pose.tail === 'swish' || pose.tail === 'up') ? Math.round(swish * i * 0.4) : 0;
    tailCells.push([tailBaseX + seg[0] + wag, tailBaseY + seg[1], seg[2]]);
  }
  for (const c of tailCells) fill(m, c[0], c[1], c[2], c[2], 'W');

  /* body: rounded slab */
  for (let j = bodyTop; j <= bodyBottom; j++) {
    const edge = Math.min(j - bodyTop, bodyBottom - j);
    const inset = edge === 0 ? 2 : edge === 1 ? 1 : 0;
    fill(m, bodyX + inset, j, bodyW - inset * 2, 1, 'W');
  }

  /* haunch so sitting and loafing poses reach the floor */
  if (pose.legs === 'sit' || pose.legs === 'tuck') {
    const hx = bodyX + bodyW - 8;
    for (let j = bodyBottom; j <= FEET_Y; j++) fill(m, hx, j, 7, 1, 'W');
    fill(m, hx, FEET_Y, 4, 1, 's');
  }

  /* legs. Far-side pair is a shade darker so they read as separate legs. */
  if (legLen > 0) {
    const legXs = [bodyX + 1, bodyX + 5, bodyX + bodyW - 7, bodyX + bodyW - 3];
    const offs = [0, 0.5, 0.25, 0.75];
    const far = [true, false, true, false];
    const hindTucked = pose.legs === 'sit';
    const footLine = pose.airborne ? bodyBottom + legLen : FEET_Y;
    for (let i = 0; i < 4; i++) {
      if (hindTucked && i >= 2) continue;
      let lift = 0, slide = 0;
      if (pose.legs === 'cycle') {
        const a = (phase + offs[i]) % 1;
        lift = a < 0.5 ? Math.round(Math.sin(a * Math.PI) * 2) : 0;
        slide = Math.round(Math.cos(a * Math.PI * 2));
      }
      if (pose.legs === 'leap') slide = i < 2 ? -2 : 2;
      const top = bodyBottom - 1;
      const bottom = footLine - lift;
      const shade = far[i] ? 'S' : 'W';
      fill(m, legXs[i] + slide, top, 3, bottom - top + 1, shade);
      fill(m, legXs[i] + slide, bottom, 3, 1, far[i] ? 'S' : 's');
    }
  } else {
    fill(m, bodyX + 2, bodyBottom - 1, 4, 2, 'W');
    fill(m, bodyX + 7, bodyBottom - 1, 3, 2, 'S');
  }

  /* head */
  const headDX = pose.headDX || 0, headDY = pose.headDY || 0;
  const headX = 1 + headDX;
  const headTop = bodyTop - 6 + headDY + (b.plump ? 1 : 0);

  /* ears first, the head paints over their base */
  fill(m, headX + 2, headTop - 1, 3, 2, 'W');
  fill(m, headX + 3, headTop - 2, 1, 1, 'W');
  fill(m, headX + 6, headTop - 1, 3, 2, 'W');
  fill(m, headX + 7, headTop - 2, 1, 1, 'W');

  for (let r = 0; r < ROUND_HEAD.length; r++) {
    const inset = ROUND_HEAD[r];
    fill(m, headX + inset, headTop + r, 11 - inset * 2, 1, 'W');
  }

  /* calico patches, clipped to fur */
  for (const p of def.patches) {
    const isHead = p.y < 8;
    const px = isHead ? headX + p.x : p.x;
    const py = isHead ? headTop + p.y - 2 : bodyTop + (p.y - 9);
    tint(m, px, py, p.w, p.h, p.c);
  }
  for (let i = 4; i < tailCells.length; i++) {
    const c = tailCells[i];
    tint(m, c[0], c[1], c[2], c[2], def.tailPatch);
  }

  /* inner ears */
  fill(m, headX + 3, headTop - 1, 1, 1, 'P');
  fill(m, headX + 7, headTop - 1, 1, 1, 'P');

  /* face */
  const eyeY = headTop + 4;
  const eyes = pose.eyes;
  if (eyes === 'closed') {
    fill(m, headX + 2, eyeY + 1, 3, 1, 'D');
    fill(m, headX + 6, eyeY + 1, 3, 1, 'D');
  } else if (eyes === 'happy') {
    fill(m, headX + 2, eyeY + 1, 1, 1, 'D'); fill(m, headX + 3, eyeY, 2, 1, 'D');
    fill(m, headX + 6, eyeY, 2, 1, 'D'); fill(m, headX + 8, eyeY + 1, 1, 1, 'D');
  } else {
    const h = eyes === 'half' ? 1 : 2;
    const w = eyes === 'wide' ? 3 : 2;
    fill(m, headX + 2, eyeY, w, h, def.eye);
    fill(m, headX + 6, eyeY, w, h, def.eye);
    if (eyes !== 'half') {
      fill(m, headX + 3, eyeY, 1, h, 'D');
      fill(m, headX + 7, eyeY, 1, h, 'D');
      fill(m, headX + 2, eyeY, 1, 1, 'L');
      fill(m, headX + 6, eyeY, 1, 1, 'L');
    }
  }
  fill(m, headX + 4, eyeY + 3, 2, 1, 'P');       // nose
  fill(m, headX + 4, eyeY + 4, 1, 1, 'D');       // mouth
  fill(m, headX + 6, eyeY + 4, 1, 1, 'D');

  /* underside shading, only on fur the patches left plain white */
  for (let x = bodyX; x < bodyX + bodyW; x++) {
    if (m[bodyBottom] && m[bodyBottom][x] === 'W') m[bodyBottom][x] = 's';
  }

  return m;
}

/* dark outline: any empty cell touching fur becomes outline */
function outlineCells(m) {
  const out = [];
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      if (m[y][x]) continue;
      if ((y > 0 && m[y - 1][x]) || (y < GRID_H - 1 && m[y + 1][x]) ||
          (x > 0 && m[y][x - 1]) || (x < GRID_W - 1 && m[y][x + 1])) out.push([x, y]);
    }
  }
  return out;
}

/* paint a built matrix. ox/oy is the sprite box top-left in canvas pixels. */
function drawMatrix(ctx, m, ox, oy, s, flip) {
  ctx.fillStyle = PALETTE.D;
  for (const c of outlineCells(m)) {
    const dx = flip ? (GRID_W - 1 - c[0]) : c[0];
    ctx.fillRect(ox + dx * s, oy + c[1] * s, s, s);
  }
  for (let y = 0; y < GRID_H; y++) {
    for (let x = 0; x < GRID_W; x++) {
      const c = m[y][x];
      if (!c) continue;
      const dx = flip ? (GRID_W - 1 - x) : x;
      ctx.fillStyle = PALETTE[c] || c;
      ctx.fillRect(ox + dx * s, oy + y * s, s, s);
    }
  }
}

/* ---------- props, as string art ----------
   . = empty, D = outline, X = variable fill, other letters index PALETTE. */
const ART = {
  bowl: [
    '..XXXXXXXXXX..',
    '.DXXXXXXXXXXD.',
    'DBBBBBBBBBBBBD',
    'DBBBBBBBBBBBBD',
    '.DBBBBBBBBBBD.',
    '..DBBBBBBBBD..',
    '...DDDDDDDD...',
  ],
  emptyBowl: [
    '..............',
    '.D..........D.',
    'DBBBBBBBBBBBBD',
    'DBBBBBBBBBBBBD',
    '.DBBBBBBBBBBD.',
    '..DBBBBBBBBD..',
    '...DDDDDDDD...',
  ],
  litter: [
    '..DDDDDDDDDDDDDDDDDDDD..',
    '.DXXXsXXXXXXsXXXXXsXXXD.',
    'DXXXXXXXXXXXXXXXXXXXXXXD',
    'DBDDDDDDDDDDDDDDDDDDDDBD',
    'DBBBBBBBBBBBBBBBBBBBBBBD',
    'DBBBBBBBBBBBBBBBBBBBBBBD',
    '.DBBBBBBBBBBBBBBBBBBBBD.',
    '..DDDDDDDDDDDDDDDDDDDD..',
  ],
  bed: [
    '........DDDDDDDDDD........',
    '.....DDDBBBBBBBBBBDDD.....',
    '...DDBBBBBBBBBBBBBBBBDD...',
    '..DBXXXXXXXXXXXXXXXXXXBD..',
    '..DBXXXXXXXXXXXXXXXXXXBD..',
    '..DBBBBBBBBBBBBBBBBBBBBD..',
    '...DDBBBBBBBBBBBBBBBBDD...',
    '.....DDDDDDDDDDDDDDDD.....',
  ],
  plant: [
    '..G.G.G..',
    '.GGGGGGG.',
    'GGGGGGGGG',
    '.GGGGGGG.',
    '...GGG...',
    '..DXXXD..',
    '..DXXXD..',
    '..DDDDD..',
  ],
  mouse: [
    '..DDD..',
    '.DXXXD.',
    'DXXXXXD',
    '.DDDDDD',
    '.....DD',
  ],
  heart: [
    '.DD.DD.',
    'DXXDXXD',
    'DXXXXXD',
    '.DXXXD.',
    '..DXD..',
    '...D...',
  ],
  zed: [
    'XXXX',
    '..X.',
    '.X..',
    'XXXX',
  ],
  sparkle: [
    '..X..',
    '.XXX.',
    'XXXXX',
    '.XXX.',
    '..X..',
  ],
  hairball: [
    '..DDD...',
    '.DXXXD..',
    'DXXXXXD.',
    'DXXXXXD.',
    '.DDDDD..',
  ],
  brush: [
    '..DDDD..',
    '.DXXXXD.',
    'DXXXXXXD',
    'DssssssD',
    '.D.DD.D.',
  ],
  fish: [
    '..DDD..D',
    '.DXXXDDD',
    'DXXXXXXD',
    '.DXXXDDD',
    '..DDD..D',
  ],
};

function drawArt(ctx, art, ox, oy, s, keys) {
  const map = Object.assign({ B: '#8a6ea8', X: '#f7f0e4' }, keys || {});
  for (let y = 0; y < art.length; y++) {
    const row = art[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const col = map[ch] || PALETTE[ch] || ch;
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(ox + x * s, oy + y * s, s, s);
    }
  }
}

function artWidth(art) { return Math.max.apply(null, art.map(r => r.length)); }
