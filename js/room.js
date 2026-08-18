/* CALICO CARE - the room.
   Everything is drawn on a 160x110 virtual pixel grid and scaled up by a whole
   number, which is what keeps the bit look honest: no half pixels anywhere. */

const VW = 160, VH = 110, FLOOR_Y = 72;

const POI = {
  bed:    { x: 4,   y: FLOOR_Y - 6 },
  plant:  { x: 34,  y: FLOOR_Y - 8 },
  food:   { x: 46,  y: FLOOR_Y + 5 },
  water:  { x: 64,  y: FLOOR_Y + 5 },
  litter: { x: 104, y: FLOOR_Y + 1 },
  tree:   { x: 124, y: FLOOR_Y },
};

/* where a cat stands to use a thing */
const STAND = { bed: 4, food: 44, water: 62, litter: 106, tree: 120 };

const Room = {
  canvas: null,
  ctx: null,
  scale: 3,
  save: null,
  actors: [],
  effects: [],
  t: 0,
  last: 0,
  onTap: null,
  feather: null,

  init(canvas, save) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.save = save;
    this.actors = ['suki', 'nala'].map((id, i) => ({
      id,
      def: CATS[id],
      x: id === 'nala' ? 96 : 36,
      dir: id === 'nala' ? -1 : 1,
      dy: id === 'nala' ? 14 : 3,
      state: 'idle',
      pose: 'sit',
      phase: 0,
      timer: 1 + i,
      targetX: null,
      blinkAt: 2 + i * 1.7,
      say: null,
    }));
    this.resize();
    window.addEventListener('resize', () => this.resize());
    canvas.addEventListener('pointerdown', (e) => this.pointer(e));
    canvas.addEventListener('pointermove', (e) => {
      if (!this.feather) return;
      e.preventDefault();
      this.dragFeather(this.toVirtual(e));
    });
  },

  resize() {
    const box = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const scale = Math.max(1, Math.floor((box.width * dpr) / VW));
    this.scale = scale;
    this.canvas.width = VW * scale;
    this.canvas.height = VH * scale;
    this.ctx.imageSmoothingEnabled = false;
  },

  toVirtual(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width * VW,
      y: (e.clientY - r.top) / r.height * VH,
    };
  },

  pointer(e) {
    e.preventDefault();
    const p = this.toVirtual(e);
    if (this.feather) { this.dragFeather(p); return; }
    if (!this.onTap) return;

    for (const a of this.actors) {
      const dy = this.actorDY(a);
      const left = a.x - 2, right = a.x + GRID_W + 2;
      const top = FLOOR_Y + dy - 24, bottom = FLOOR_Y + dy + 3;
      if (p.x >= left && p.x <= right && p.y >= top && p.y <= bottom) {
        this.onTap({ type: 'cat', id: a.id, x: a.x + 14, y: top + 4 });
        return;
      }
    }
    if (p.y > FLOOR_Y - 12) {
      for (const m of this.save.world.messes) {
        const mx = 20 + m.x * 112;
        if (Math.abs(p.x - mx) < 9) { this.onTap({ type: 'mess' }); return; }
      }
      const widths = { food: 14, water: 14, litter: 24 };
      for (const key of ['food', 'water', 'litter']) {
        const px = POI[key].x;
        if (p.x >= px - 3 && p.x <= px + widths[key] + 3) { this.onTap({ type: key }); return; }
      }
    }
    this.onTap({ type: 'room', x: p.x, y: p.y });
  },

  /* the feather follows the finger, but stays inside the room */
  dragFeather(p) {
    this.feather.x = Math.max(8, Math.min(VW - 8, p.x));
    this.feather.y = Math.max(14, Math.min(FLOOR_Y + 22, p.y));
  },

  /* cats lie lower when they are curled up in the bed */
  actorDY(a) {
    return (a.state === 'sleep' && a.inBed) ? 2 : a.dy;
  },

  spark(x, y, kind) {
    this.effects.push({ x, y, kind, life: kind === 'heart' ? 1.6 : 1.1, age: 0 });
  },

  say(catId, text) {
    const a = this.actors.find(z => z.id === catId);
    if (a) a.say = { text, age: 0 };
  },

  /* ---------- cat behaviour ---------- */
  decide(a, dt) {
    const cat = this.save.cats[a.id];
    const w = this.save.world;

    if (this.feather && this.feather.catId === a.id) { a.state = 'chase'; return; }
    if (this.feather) { a.state = 'watch'; a.targetX = null; return; }

    a.timer -= dt;
    if (a.state === 'walk' && a.targetX !== null && Math.abs(a.x - a.targetX) < 2) {
      a.x = a.targetX; a.targetX = null;
      a.state = a.goal || 'idle';
      a.timer = a.goal === 'eat' ? 6 : a.goal === 'drink' ? 4 : 3;
      a.goal = null;
    }

    const go = (key, goal) => {
      a.targetX = STAND[key];
      a.goal = goal;
      a.state = Math.abs(a.x - a.targetX) < 2 ? goal : 'walk';
      a.timer = 4;
    };

    /* falling asleep overrides whatever they were in the middle of */
    if (cat.asleep) {
      /* the bed only fits one cat, so whoever gets there first keeps it */
      if (!this.bedOwner || this.bedOwner === a.id) {
        this.bedOwner = a.id;
        const bedX = STAND.bed;
        if (Math.abs(a.x - bedX) > 3) { a.targetX = bedX; a.goal = 'sleep'; a.state = 'walk'; a.inBed = false; }
        else { a.state = 'sleep'; a.x = bedX; a.inBed = true; }
      } else {
        a.state = 'sleep';
        a.inBed = false;
      }
      a.timer = 2;
      return;
    }
    if (this.bedOwner === a.id) { this.bedOwner = null; a.inBed = false; }
    if (a.state === 'sleep') { a.state = 'idle'; a.timer = 0; }
    if (a.timer > 0 && a.state !== 'idle') return;

    if (cat.fullness < 68 && w.food >= 3) return go('food', 'eat');
    if (cat.hydration < 62 && w.water >= 2) return go('water', 'drink');
    if (cat.bladder > TRAITS[a.id].litterEvery * 0.85) return go('litter', 'litterbox');
    if (cat.clean < 55) { a.state = 'groom'; a.timer = 4; return; }

    /* otherwise potter about. Bored cats pace, content cats settle. */
    const r = Math.random();
    if (cat.fun < 40 || r < 0.45) {
      a.targetX = 8 + Math.random() * (VW - 48);
      a.goal = 'idle';
      a.state = 'walk';
      a.timer = 8;
    } else if (r < 0.6 && this.save.inventory.tree) {
      go('tree', 'sit');
    } else if (r < 0.78) {
      a.state = 'sit'; a.timer = 3 + Math.random() * 4;
    } else {
      a.state = 'loaf'; a.timer = 5 + Math.random() * 6;
    }
  },

  moveActor(a, dt) {
    const base = 16 * a.def.speed;
    if (a.state === 'chase') {
      const f = this.feather;
      const dx = f.x - (a.x + GRID_W / 2);
      const dist = Math.abs(dx);
      const chaseSpeed = base * 2.1;
      const floor = FLOOR_Y + a.dy;
      const high = f.y < floor - 22;          // feather held above her back

      if (dist > 8) {
        a.x += Math.sign(dx) * Math.min(dist, chaseSpeed * dt);
        a.dir = Math.sign(dx) > 0 ? 1 : -1;
        a.pose = 'walk';
        a.phase = (a.phase + dt * 3.4 * a.def.speed) % 1;
        a.jumpTo = 0;
      } else {
        /* close enough to strike: rear up at a high feather, crouch at a low one */
        a.pose = (f.pounceFor > 0 || high) ? 'pounce' : 'play';
        a.jumpTo = high ? 9 : 0;
      }
      a.jump = (a.jump || 0) + ((a.jumpTo || 0) - (a.jump || 0)) * Math.min(1, dt * 11);

      /* Suki is slower but swipes wider, Nala is quick and precise */
      const reach = a.def.id === 'suki' ? 17 : 13;
      const inReach = Math.abs(dx) < reach && f.y > floor - 46;
      if (inReach && f.cool <= 0) {
        f.catches += 1;
        f.cool = 0.5;
        f.pounceFor = 0.3;
        this.spark(f.x, f.y, 'sparkle');
        f.x = 18 + Math.random() * (VW - 40);
        f.y = 34 + Math.random() * 30;
      }
      return;
    }
    a.jump = (a.jump || 0) * (1 - Math.min(1, dt * 10));

    if (a.state === 'walk' && a.targetX !== null) {
      const dx = a.targetX - a.x;
      a.dir = dx > 0 ? 1 : -1;
      a.x += Math.sign(dx) * Math.min(Math.abs(dx), base * dt);
      a.pose = 'walk';
      a.phase = (a.phase + dt * 2.6 * a.def.speed) % 1;
      return;
    }

    /* face the bowl or tray so the lowered head lands on it */
    if (a.state === 'eat' || a.state === 'drink' || a.state === 'litterbox') a.dir = -1;

    a.pose = a.state === 'eat' ? 'eat'
      : a.state === 'drink' ? 'drink'
      : a.state === 'sleep' ? 'sleep'
      : a.state === 'groom' ? 'groom'
      : a.state === 'litterbox' ? 'sit'
      : a.state === 'loaf' ? 'loaf'
      : a.state === 'watch' ? 'sit'
      : a.state === 'sit' ? 'sit'
      : 'stand';
  },

  /* ---------- painting ---------- */
  skyColours() {
    const h = new Date().getHours() + new Date().getMinutes() / 60;
    if (h >= 7 && h < 9) return { top: '#f9a06a', bottom: '#ffd9a0', night: false };
    if (h >= 9 && h < 17.5) return { top: '#6fc2f2', bottom: '#bfe9ff', night: false };
    if (h >= 17.5 && h < 20) return { top: '#e2724f', bottom: '#f7b45c', night: false };
    if (h >= 20 && h < 21.5) return { top: '#3c3a7a', bottom: '#8a5f8f', night: true };
    return { top: '#101031', bottom: '#22224d', night: true };
  },

  drawRoom() {
    const ctx = this.ctx, s = this.save;
    const sky = this.skyColours();
    const dim = sky.night || !s.lightsOn;

    /* wall */
    ctx.fillStyle = dim ? '#3a2c46' : '#6b5478';
    ctx.fillRect(0, 0, VW, FLOOR_Y);
    ctx.fillStyle = dim ? '#332741' : '#5d4869';
    for (let x = 0; x < VW; x += 8) ctx.fillRect(x, 0, 1, FLOOR_Y);
    ctx.fillStyle = dim ? '#2a2036' : '#4a3856';
    ctx.fillRect(0, FLOOR_Y - 6, VW, 3);

    /* window */
    const wx = 14, wy = 9, ww = 46, wh = 30;
    ctx.fillStyle = '#2a2036';
    ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
    const g = ctx.createLinearGradient(0, wy, 0, wy + wh);
    g.addColorStop(0, sky.top); g.addColorStop(1, sky.bottom);
    ctx.fillStyle = g;
    ctx.fillRect(wx, wy, ww, wh);
    if (sky.night) {
      ctx.fillStyle = '#fff6e0';
      const stars = [[6, 5], [15, 9], [24, 4], [33, 12], [39, 6], [10, 18], [30, 20]];
      for (const st of stars) {
        const tw = (Math.sin(this.t * 2 + st[0]) + 1) / 2;
        if (tw > 0.35) ctx.fillRect(wx + st[0], wy + st[1], 1, 1);
      }
      ctx.fillStyle = '#fdf6d8';
      ctx.fillRect(wx + 30, wy + 4, 6, 6);
      ctx.fillStyle = g;
      ctx.fillRect(wx + 28, wy + 3, 4, 5);
    } else {
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(wx + 32, wy + 4, 5, 5);
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillRect(wx + 6, wy + 12, 12, 3);
      ctx.fillRect(wx + 9, wy + 9, 7, 3);
      ctx.fillRect(wx + 22, wy + 20, 10, 2);
    }
    if (s.inventory.feeder) {
      ctx.fillStyle = '#7a5c44';
      ctx.fillRect(wx + 6, wy + wh - 10, 10, 2);
      ctx.fillRect(wx + 10, wy + wh - 16, 2, 6);
      if (Math.sin(this.t * 1.3) > 0) {
        ctx.fillStyle = '#f0d264';
        ctx.fillRect(wx + 8, wy + wh - 13, 3, 3);
        ctx.fillStyle = '#241a17';
        ctx.fillRect(wx + 11, wy + wh - 12, 1, 1);
      }
    }
    ctx.fillStyle = '#2a2036';
    ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
    ctx.fillRect(wx, wy + wh / 2 - 1, ww, 2);

    /* framed photo of the two cats */
    ctx.fillStyle = '#2a2036'; ctx.fillRect(116, 14, 24, 20);
    ctx.fillStyle = dim ? '#8b7a9c' : '#d9c9e8'; ctx.fillRect(119, 17, 18, 14);
    ctx.fillStyle = '#e8862c'; ctx.fillRect(123, 23, 4, 6);
    ctx.fillStyle = '#42332c'; ctx.fillRect(130, 23, 4, 6);
    ctx.fillStyle = '#f7f0e4'; ctx.fillRect(123, 20, 4, 3); ctx.fillRect(130, 20, 4, 3);
    ctx.fillStyle = '#241a17'; ctx.fillRect(124, 21, 1, 1); ctx.fillRect(126, 21, 1, 1);
    ctx.fillRect(131, 21, 1, 1); ctx.fillRect(133, 21, 1, 1);

    /* floor */
    ctx.fillStyle = dim ? '#4a3324' : '#7a5334';
    ctx.fillRect(0, FLOOR_Y - 3, VW, VH - FLOOR_Y + 3);
    ctx.fillStyle = dim ? '#3d2a1e' : '#6a462c';
    for (let x = -4; x < VW; x += 14) {
      ctx.fillRect(x, FLOOR_Y - 3, 1, VH);
    }
    for (let y = FLOOR_Y + 6; y < VH; y += 9) ctx.fillRect(0, y, VW, 1);

    /* rug */
    ctx.fillStyle = dim ? '#5a3f63' : '#9a6fa8';
    ctx.fillRect(28, FLOOR_Y + 15, 92, 18);
    ctx.fillStyle = dim ? '#6c4c76' : '#b184c0';
    ctx.fillRect(32, FLOOR_Y + 19, 84, 11);
    ctx.fillStyle = dim ? '#4a334f' : '#825b90';
    ctx.fillRect(44, FLOOR_Y + 22, 60, 5);

    /* cat tree */
    if (s.inventory.tree) {
      const tx = POI.tree.x, baseY = FLOOR_Y + 6;
      /* base */
      ctx.fillStyle = '#241a17'; ctx.fillRect(tx + 3, baseY - 4, 22, 5);
      ctx.fillStyle = '#7a5c44'; ctx.fillRect(tx + 4, baseY - 3, 20, 3);
      /* sisal post */
      ctx.fillStyle = '#5b4636'; ctx.fillRect(tx + 11, baseY - 30, 7, 27);
      ctx.fillStyle = '#4a382a';
      for (let y = baseY - 29; y < baseY - 3; y += 3) ctx.fillRect(tx + 11, y, 7, 1);
      /* lower shelf */
      ctx.fillStyle = '#241a17'; ctx.fillRect(tx + 2, baseY - 17, 14, 5);
      ctx.fillStyle = '#8d6e54'; ctx.fillRect(tx + 3, baseY - 16, 12, 3);
      /* top platform with a rim so it does not read as a table */
      ctx.fillStyle = '#241a17'; ctx.fillRect(tx + 3, baseY - 36, 23, 8);
      ctx.fillStyle = '#8d6e54'; ctx.fillRect(tx + 4, baseY - 35, 21, 6);
      ctx.fillStyle = '#a3856a'; ctx.fillRect(tx + 4, baseY - 35, 21, 2);
      ctx.fillStyle = '#6a5140'; ctx.fillRect(tx + 4, baseY - 31, 21, 2);
      /* dangling pom-pom */
      ctx.fillStyle = '#241a17'; ctx.fillRect(tx + 22, baseY - 28, 1, 5);
      ctx.fillStyle = '#f26d8b'; ctx.fillRect(tx + 21, baseY - 24, 3, 3);
    }

    /* houseplant the cats are not supposed to chew */
    drawArt(ctx, ART.plant, POI.plant.x, POI.plant.y, 1, { X: '#b5613a' });

    /* bowls */
    const foodLevel = s.world.food, waterLevel = s.world.water;
    drawArt(ctx, foodLevel > 4 ? ART.bowl : ART.emptyBowl, POI.food.x, POI.food.y, 1,
      { B: '#c85c8e', X: foodLevel > 55 ? '#8a5a2b' : '#6f4420' });
    drawArt(ctx, waterLevel > 4 ? ART.bowl : ART.emptyBowl, POI.water.x, POI.water.y, 1,
      { B: '#4f9fd6', X: '#8fd8ff' });

    /* litter tray */
    drawArt(ctx, ART.litter, POI.litter.x, POI.litter.y, 1,
      { B: '#7b8794', X: s.world.litterClean > 45 ? '#d8cfc0' : '#a89a86' });
    if (s.world.litterClean < 45) {
      ctx.fillStyle = '#5b4636';
      ctx.fillRect(POI.litter.x + 5, POI.litter.y + 2, 3, 2);
      ctx.fillRect(POI.litter.x + 14, POI.litter.y + 1, 3, 2);
    }

    /* bed and blanket */
    drawArt(ctx, ART.bed, POI.bed.x, POI.bed.y, 1,
      { B: '#3f7d6a', X: s.inventory.blanket ? '#e5738f' : '#6fc0a6' });

    /* toy mouse on the rug */
    drawArt(ctx, ART.mouse, 96, FLOOR_Y + 26, 1, { X: '#c9c2d6' });

    /* messes */
    for (const m of s.world.messes) {
      drawArt(ctx, ART.hairball, 20 + m.x * 112, FLOOR_Y + 24, 1, { X: '#8d6a3f' });
    }

    /* night overlay + lamp glow */
    if (dim) {
      ctx.fillStyle = 'rgba(12,8,30,.34)';
      ctx.fillRect(0, 0, VW, VH);
      if (s.lightsOn) {
        ctx.fillStyle = 'rgba(255,214,140,.16)';
        ctx.fillRect(0, 0, VW, VH);
      }
    }
  },

  drawActors() {
    const ctx = this.ctx;
    const order = this.actors.slice().sort((p, q) => this.actorDY(p) - this.actorDY(q));
    for (const a of order) {
      const dy = this.actorDY(a);
      const cat = this.save.cats[a.id];
      let override = null;
      if (!cat.asleep && this.t > a.blinkAt) {
        override = { eyes: 'closed' };
        if (this.t > a.blinkAt + 0.12) a.blinkAt = this.t + 2 + Math.random() * 4;
      }
      const mood = moodOf(cat);
      if (!cat.asleep && (mood === 'delighted') && a.state === 'sit') override = { eyes: 'happy' };
      if (mood === 'sulking' && a.state === 'loaf') a.pose = 'sulk';

      const m = buildCat(a.def, a.pose, a.phase, this.t, override);
      const oy = FLOOR_Y + dy - FEET_Y - 1 - Math.round(a.jump || 0);
      /* shadow */
      ctx.fillStyle = 'rgba(20,10,30,.25)';
      ctx.fillRect(a.x + 6, FLOOR_Y + dy + 1, GRID_W - 14, 2);
      drawMatrix(ctx, m, a.x, oy, 1, a.dir > 0);

      if (cat.asleep) {
        const zx = a.x + (a.dir > 0 ? GRID_W - 6 : 2);
        for (let i = 0; i < 2; i++) {
          const f = (this.t * 0.6 + i * 0.5) % 1;
          ctx.globalAlpha = 1 - f;
          drawArt(ctx, ART.zed, zx + f * 4, oy + 2 - f * 8, 1, { X: '#cfe8ff' });
        }
        ctx.globalAlpha = 1;
      }

      const need = worstNeed(cat);
      if (need && !cat.asleep) {
        const bx = a.x + 10, by = oy - 8 + Math.sin(this.t * 3) * 1;
        ctx.fillStyle = '#241a17'; ctx.fillRect(bx - 1, by - 1, 7, 10);
        ctx.fillStyle = '#ffd166'; ctx.fillRect(bx, by, 5, 8);
        ctx.fillStyle = '#241a17';
        ctx.fillRect(bx + 2, by + 1, 1, 4);
        ctx.fillRect(bx + 2, by + 6, 1, 1);
      }

      if (a.say) {
        a.say.age += 1 / 60;
        if (a.say.age > 2.2) a.say = null;
        else {
          ctx.font = '5px monospace';
          ctx.fillStyle = '#241a17';
          const w = ctx.measureText(a.say.text).width + 4;
          ctx.fillRect(a.x + 4, oy - 12, w, 8);
          ctx.fillStyle = '#fff6e0';
          ctx.fillText(a.say.text, a.x + 6, oy - 6);
        }
      }
    }
  },

  drawEffects(dt) {
    const ctx = this.ctx;
    for (const e of this.effects) {
      e.age += dt;
      const p = e.age / e.life;
      ctx.globalAlpha = Math.max(0, 1 - p);
      if (e.kind === 'heart') drawArt(ctx, ART.heart, e.x, e.y - p * 16, 1, { X: '#ff6b8b' });
      else if (e.kind === 'sparkle') drawArt(ctx, ART.sparkle, e.x, e.y - p * 10, 1, { X: '#ffe38a' });
      else if (e.kind === 'crumb') drawArt(ctx, ART.sparkle, e.x, e.y - p * 6, 1, { X: '#c98f4a' });
      ctx.globalAlpha = 1;
    }
    this.effects = this.effects.filter(e => e.age < e.life);
  },

  drawFeather(dt) {
    if (!this.feather) return;
    const ctx = this.ctx, f = this.feather;
    f.cool -= dt;
    f.pounceFor -= dt;
    f.time -= dt;
    /* string back to the top of the room */
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(f.x + 2, 0); ctx.lineTo(f.x + 2, f.y); ctx.stroke();
    ctx.fillStyle = '#f26d8b';
    ctx.fillRect(f.x, f.y, 3, 3);
    ctx.fillStyle = '#8fd8ff';
    ctx.fillRect(f.x - 2, f.y - 3, 2, 4);
    ctx.fillRect(f.x + 3, f.y - 2, 2, 4);

    const label = Math.ceil(Math.max(0, f.time)) + 's   catches ' + f.catches;
    ctx.font = '7px monospace';
    const lw = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(13,7,24,.8)';
    ctx.fillRect(2, 1, lw + 6, 11);
    ctx.fillStyle = '#ffd166';
    ctx.fillText(label, 5, 9);

    if (f.time <= 0) {
      const done = f.onEnd, catches = f.catches, catId = f.catId;
      this.feather = null;
      for (const a of this.actors) { a.state = 'idle'; a.timer = 0.5; }
      done(catId, catches);
    }
  },

  startFeather(catId, onEnd) {
    this.feather = {
      catId, x: VW / 2, y: 50, catches: 0, cool: 0, pounceFor: 0, time: 22, onEnd,
    };
  },

  frame(now) {
    if (!this.last) this.last = now;
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (dt > 0.1) dt = 0.1;
    this.t += dt;

    const ctx = this.ctx;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    ctx.clearRect(0, 0, VW, VH);

    this.drawRoom();

    for (const a of this.actors) {
      this.decide(a, dt);
      this.moveActor(a, dt);
      a.x = Math.max(2, Math.min(VW - GRID_W - 2, a.x));
      if (a.state === 'eat' && Math.random() < 0.04) this.spark(a.x + 6, FLOOR_Y - 8, 'crumb');
    }
    this.drawActors();
    this.drawEffects(dt);
    this.drawFeather(dt);
  },
};
