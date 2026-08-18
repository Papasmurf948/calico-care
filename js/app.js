/* CALICO CARE - wiring. Owns the save, the clock, and every button. */

const save = loadState();
const digest = catchUp(save);
/* persist straight away: if the tab is closed before the first autosave,
   the missed hours must not get simulated a second time on the next visit. */
saveState(save);

const el = (id) => document.getElementById(id);
const cards = {};
let playing = false;

/* ---------- tiny bleeper ---------- */
const Sfx = (() => {
  let ac = null;
  const ctx = () => {
    if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C(); }
    return ac;
  };
  function tone(freq, dur, type, gain, slideTo) {
    if (save.muted) return;
    const a = ctx(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, a.currentTime);
    if (slideTo) o.frequency.linearRampToValueAtTime(slideTo, a.currentTime + dur);
    g.gain.setValueAtTime(gain || 0.05, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination);
    o.start(); o.stop(a.currentTime + dur);
  }
  return {
    click: () => tone(320, 0.06, 'square', 0.04),
    meow: () => { tone(620, 0.12, 'triangle', 0.06, 780); setTimeout(() => tone(520, 0.16, 'triangle', 0.05, 420), 110); },
    purr: () => tone(90, 0.35, 'sawtooth', 0.035, 70),
    coin: () => { tone(880, 0.07, 'square', 0.05); setTimeout(() => tone(1320, 0.09, 'square', 0.045), 70); },
    bad: () => tone(180, 0.18, 'square', 0.05, 110),
    level: () => { [660, 880, 1100].forEach((f, i) => setTimeout(() => tone(f, 0.12, 'square', 0.05), i * 90)); },
  };
})();

/* ---------- log + toast ---------- */
function pushLog(msg) {
  save.log.unshift({ msg, at: Date.now() });
  save.log = save.log.slice(0, 30);
  renderLog();
}

function renderLog() {
  const list = el('log');
  list.innerHTML = '';
  for (const entry of save.log.slice(0, 6)) {
    const li = document.createElement('li');
    const d = new Date(entry.at);
    const stamp = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    li.innerHTML = '<span class="stamp">' + stamp + '</span> ' + entry.msg;
    list.appendChild(li);
  }
}

function toast(msg, good) {
  const t = el('toast');
  t.textContent = msg;
  t.className = 'toast show' + (good === false ? ' bad' : '');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.className = 'toast'; }, 2600);
}

/* ---------- action plumbing ---------- */
function runAction(result, catId) {
  if (!result) return;
  if (!result.ok) { Sfx.bad(); toast(result.msg, false); return; }
  toast(result.msg, true);
  pushLog(result.msg);
  if (result.xp && catId) {
    for (const line of grantXp(save, catId, result.xp)) {
      pushLog(line);
      toast(line, true);
      Sfx.level();
    }
  }
  saveState(save);
  render();
}

function petCat(catId) {
  const before = save.cats[catId].petCharge;
  const res = Actions.pet(save, catId);
  const actor = Room.actors.find(a => a.id === catId);
  if (res.xp > 0) {
    Sfx.purr();
    if (actor) Room.spark(actor.x + 10, FLOOR_Y + actor.dy - 26, 'heart');
  } else {
    Sfx.bad();
  }
  if (before < 18) Room.say(catId, 'hmph');
  runAction(res, catId);
}

function startPlay(catId) {
  if (playing) return;
  if (save.cats[catId].energy < 12) {
    Sfx.bad();
    toast(CATS[catId].name + ' is far too tired to play.', false);
    return;
  }
  playing = true;
  el('play-hint').classList.add('show');
  document.body.classList.add('playing');
  Sfx.meow();
  Room.startFeather(catId, (id, catches) => {
    playing = false;
    el('play-hint').classList.remove('show');
    document.body.classList.remove('playing');
    const res = Actions.playResult(save, id, catches);
    if (res.coins > 0) Sfx.coin();
    runAction(res, id);
  });
}

/* ---------- rendering ---------- */
const NEED_ORDER = ['fullness', 'hydration', 'energy', 'fun', 'clean'];

function buildCards() {
  for (const id of ['nala', 'suki']) {
    const card = el('card-' + id);
    cards[id] = {
      root: card,
      mood: card.querySelector('.mood'),
      bars: {},
      bondFill: card.querySelector('.bond .fill'),
      bondText: card.querySelector('.bond-text'),
    };
    const barWrap = card.querySelector('.bars');
    for (const need of NEED_ORDER) {
      const row = document.createElement('div');
      row.className = 'bar';
      row.innerHTML = '<span class="blabel">' + NEED_LABEL[need] + '</span>' +
        '<span class="track"><span class="fill"></span></span>' +
        '<span class="pct"></span>';
      barWrap.appendChild(row);
      cards[id].bars[need] = { row, fill: row.querySelector('.fill'), pct: row.querySelector('.pct') };
    }
    card.querySelectorAll('[data-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        Sfx.click();
        if (act === 'pet') petCat(id);
        else if (act === 'play') startPlay(id);
        else if (act === 'brush') runAction(Actions.brush(save, id), id);
        else if (act === 'treat') runAction(Actions.treat(save, id), id);
        else if (act === 'fish') runAction(Actions.fish(save, id), id);
      });
    });
  }
}

function barClass(v) {
  return v > 60 ? 'good' : v > 30 ? 'warn' : 'crit';
}

function render() {
  el('coins').textContent = save.coins;
  el('day').textContent = 'Day ' + save.stats.daysCared;
  const now = new Date();
  el('clock').textContent = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  el('lights-btn').textContent = save.lightsOn ? 'LIGHTS OFF' : 'LIGHTS ON';
  el('mute-btn').textContent = save.muted ? 'SOUND OFF' : 'SOUND ON';
  el('treat-count').textContent = save.inventory.treat;

  let alarm = false;
  for (const id of ['nala', 'suki']) {
    const cat = save.cats[id];
    const c = cards[id];
    for (const need of NEED_ORDER) {
      const v = Math.round(cat[need]);
      const bar = c.bars[need];
      bar.fill.style.width = v + '%';
      bar.fill.className = 'fill ' + barClass(v);
      bar.pct.textContent = v;
      bar.row.classList.toggle('critical', v < 25);
      if (v < 25) alarm = true;
    }
    c.mood.textContent = moodOf(cat);
    c.mood.className = 'mood m-' + moodOf(cat);
    const need = xpNeeded(cat.level);
    c.bondFill.style.width = Math.min(100, (cat.xp / need) * 100) + '%';
    c.bondText.textContent = 'Bond ' + cat.level + ' - ' + bondTitle(cat.level);
    c.root.classList.toggle('asleep', cat.asleep);
    const fishBtn = c.root.querySelector('[data-act="fish"]');
    if (fishBtn) fishBtn.classList.toggle('hidden', save.inventory.fish <= 0);
  }

  el('act-clean').classList.toggle('hidden', save.world.messes.length === 0);
  el('food-level').style.width = Math.round(save.world.food) + '%';
  el('water-level').style.width = Math.round(save.world.water) + '%';
  el('litter-level').style.width = Math.round(save.world.litterClean) + '%';

  document.title = (alarm ? '(!) ' : '') + 'Calico Care - Nala & Suki';
  renderShop();
}

function renderShop() {
  const wrap = el('shop-items');
  if (wrap.dataset.built === '1') {
    wrap.querySelectorAll('[data-item]').forEach(btn => {
      const item = SHOP.find(i => i.id === btn.dataset.item);
      const owned = item.once && save.inventory[item.id];
      btn.disabled = owned || save.coins < item.cost;
      btn.textContent = owned ? 'OWNED' : item.cost + 'c';
    });
    return;
  }
  wrap.innerHTML = '';
  for (const item of SHOP) {
    const row = document.createElement('div');
    row.className = 'shop-row';
    row.innerHTML = '<div><strong>' + item.name + '</strong><small>' + item.desc + '</small></div>';
    const btn = document.createElement('button');
    btn.dataset.item = item.id;
    btn.textContent = item.cost + 'c';
    btn.addEventListener('click', () => {
      Sfx.coin();
      runAction(Actions.buy(save, item.id));
    });
    row.appendChild(btn);
    wrap.appendChild(row);
  }
  wrap.dataset.built = '1';
  renderShop();
}

/* ---------- the clock ---------- */
function tickSim() {
  let ran = false;
  const MIN = 60 * 1000;
  while (Date.now() - save.lastTick >= MIN) {
    save.lastTick += MIN;
    for (const ev of stepMinute(save, save.lastTick)) pushLog(ev);
    ran = true;
  }
  const day = Math.floor((Date.now() - save.created) / (24 * 60 * MIN)) + 1;
  if (day > save.stats.daysCared) {
    save.stats.daysCared = day;
    save.coins += 5;
    pushLog('Day ' + day + ' together. +5 coins for showing up.');
    ran = true;
  }
  if (ran) saveState(save);
  render();
}

/* ---------- welcome back ---------- */
function showWelcome() {
  const away = digest.awayMs;
  if (away < 12 * 60 * 1000) return;
  const hours = Math.floor(away / 3600000), mins = Math.round((away % 3600000) / 60000);
  const lines = Object.entries(digest.counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([msg, n]) => '<li>' + msg + (n > 1 ? ' <em>x' + n + '</em>' : '') + '</li>')
    .join('');
  const worst = ['nala', 'suki']
    .map(id => ({ id, need: worstNeed(save.cats[id]) }))
    .filter(r => r.need);
  el('welcome-time').textContent = hours > 0 ? hours + 'h ' + mins + 'm' : mins + ' minutes';
  el('welcome-list').innerHTML = lines || '<li>They mostly slept. Suspiciously well behaved.</li>';
  el('welcome-need').textContent = worst.length
    ? worst.map(r => CATS[r.id].name + ' needs ' + NEED_LABEL[r.need].toLowerCase()).join('. ') + '.'
    : 'Both cats are fine. Somehow.';
  el('welcome').classList.add('show');
}

/* ---------- boot ---------- */
function boot() {
  buildCards();
  Room.init(el('canvas'), save);
  Room.onTap = (target) => {
    if (target.type === 'cat') petCat(target.id);
    else if (target.type === 'food') { Sfx.click(); runAction(Actions.fillFood(save)); }
    else if (target.type === 'water') { Sfx.click(); runAction(Actions.fillWater(save)); }
    else if (target.type === 'litter') { Sfx.click(); runAction(Actions.scoop(save)); }
    else if (target.type === 'mess') { Sfx.click(); runAction(Actions.clean(save)); }
  };

  el('act-food').addEventListener('click', () => { Sfx.click(); runAction(Actions.fillFood(save)); });
  el('act-water').addEventListener('click', () => { Sfx.click(); runAction(Actions.fillWater(save)); });
  el('act-scoop').addEventListener('click', () => { Sfx.click(); runAction(Actions.scoop(save)); });
  el('act-clean').addEventListener('click', () => { Sfx.click(); runAction(Actions.clean(save)); });
  el('lights-btn').addEventListener('click', () => { Sfx.click(); runAction(Actions.toggleLights(save)); });
  el('mute-btn').addEventListener('click', () => {
    save.muted = !save.muted;
    if (!save.muted) Sfx.click();
    saveState(save); render();
  });
  el('shop-btn').addEventListener('click', () => { Sfx.click(); el('shop').classList.toggle('show'); });
  el('shop-close').addEventListener('click', () => { Sfx.click(); el('shop').classList.remove('show'); });
  el('welcome-close').addEventListener('click', () => { Sfx.click(); el('welcome').classList.remove('show'); });
  el('help-btn').addEventListener('click', () => { Sfx.click(); el('help').classList.toggle('show'); });
  el('help-close').addEventListener('click', () => { Sfx.click(); el('help').classList.remove('show'); });

  renderLog();
  render();
  showWelcome();

  setInterval(tickSim, 5000);
  setInterval(() => saveState(save), 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tickSim(); });
  window.addEventListener('beforeunload', () => { save.lastVisit = Date.now(); saveState(save); });

  const loop = (now) => { Room.frame(now); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

document.addEventListener('DOMContentLoaded', boot);
