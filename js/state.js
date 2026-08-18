/* CALICO CARE - the living bit.
   The cats keep living while the tab is shut: every load replays the missed
   minutes through the same simulation step the live game uses, so behaviour
   offline and online cannot drift apart. Nothing here can kill a cat - the
   worst case is two very sulky calicos and a floor that needs scrubbing. */

const SAVE_KEY = 'calico-care-save-v1';
const MINUTE = 60 * 1000;
const MAX_CATCHUP_HOURS = 36;     // longer absences are forgiven, not simulated

/* per-hour drain while awake. Nala runs hot, Suki is a professional loaf. */
const TRAITS = {
  nala: { hunger: 10.5, thirst: 8.0, tire: 9.5, bore: 9.0, mess: 3.0, litterEvery: 200, sleepy: 0.8 },
  suki: { hunger: 7.0,  thirst: 6.0, tire: 5.5, bore: 5.0, mess: 2.0, litterEvery: 280, sleepy: 1.35 },
};

const NEEDS = ['fullness', 'hydration', 'energy', 'fun', 'clean'];

const NEED_LABEL = {
  fullness: 'Food',
  hydration: 'Water',
  energy: 'Energy',
  fun: 'Play',
  clean: 'Coat',
};

const SHOP = [
  { id: 'treat', name: 'Bag of treats', cost: 15, desc: 'Five treats. Instant delight.', stack: true },
  { id: 'fish', name: 'Fancy fish dinner', cost: 25, desc: 'Fills one cat to the brim, big bond.', stack: true },
  { id: 'wand', name: 'Feather wand v2', cost: 40, desc: 'Play sessions pay out more.', once: true },
  { id: 'blanket', name: 'Fleece blanket', cost: 35, desc: 'Naps recharge 30% faster.', once: true },
  { id: 'tree', name: 'Cat tree', cost: 80, desc: 'They get bored 25% slower.', once: true },
  { id: 'feeder', name: 'Window bird feeder', cost: 60, desc: 'Free entertainment, all day.', once: true },
];

const BOND_TITLES = [
  [0, 'New friend'], [3, 'Trusted human'], [6, 'Favourite person'],
  [10, 'Chosen one'], [14, 'Soulmate'], [20, 'Legend of the sofa'],
];

function newCat(id) {
  return {
    id,
    fullness: 80, hydration: 80, energy: 70, fun: 70, clean: 85,
    asleep: false,
    bladder: 0,          // counts up until they need the litter box
    level: 1, xp: 0,
    petCharge: 100,      // over-petting makes them walk off
    lastPetAt: 0,
  };
}

function defaultState() {
  const now = Date.now();
  return {
    v: 1,
    created: now,
    lastTick: now,
    lastVisit: now,
    coins: 20,
    lightsOn: true,
    muted: false,
    cats: { nala: newCat('nala'), suki: newCat('suki') },
    world: { food: 60, water: 70, litterClean: 90, messes: [] },
    inventory: { treat: 2, fish: 0, wand: false, blanket: false, tree: false, feeder: false },
    stats: { pets: 0, plays: 0, meals: 0, scoops: 0, daysCared: 1 },
    log: [],
  };
}

function loadState() {
  let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { raw = null; }
  if (!raw) return defaultState();
  try {
    const parsed = JSON.parse(raw);
    const base = defaultState();
    const s = Object.assign(base, parsed);
    s.cats = { nala: Object.assign(newCat('nala'), parsed.cats && parsed.cats.nala),
               suki: Object.assign(newCat('suki'), parsed.cats && parsed.cats.suki) };
    s.world = Object.assign(base.world, parsed.world);
    s.inventory = Object.assign(base.inventory, parsed.inventory);
    s.stats = Object.assign(base.stats, parsed.stats);
    if (!Array.isArray(s.world.messes)) s.world.messes = [];
    if (!Array.isArray(s.log)) s.log = [];
    return s;
  } catch (e) {
    return defaultState();
  }
}

function saveState(s) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) { /* private mode, oh well */ }
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

function isNightHour(date) {
  const h = date.getHours();
  return h >= 23 || h < 7;
}

/* ---------- one simulated minute ----------
   Used for both live play and offline catch-up. Returns event strings. */
function stepMinute(s, atMs) {
  const events = [];
  const at = new Date(atMs);
  const night = isNightHour(at);
  const dark = night || !s.lightsOn;
  const w = s.world;

  for (const id of ['nala', 'suki']) {
    const cat = s.cats[id];
    const tr = TRAITS[id];

    const who = CATS[id].name;

    /* sleep decisions */
    if (cat.asleep) {
      if (cat.energy >= 97 || (cat.fullness < 18 && w.food > 4)) {
        cat.asleep = false;
        events.push(cat.energy >= 97 ? who + ' woke up bright eyed.' : who + ' woke up hungry.');
      }
    } else {
      const wantsSleep = cat.energy < 22 || (dark && cat.energy < 62 * tr.sleepy);
      if (wantsSleep && cat.fullness > 12) {
        cat.asleep = true;
        events.push(who + ' curled up for a nap.');
      }
    }

    const asleep = cat.asleep;
    const per = (perHour) => perHour / 60;

    /* drains */
    cat.fullness -= per(tr.hunger * (asleep ? 0.45 : 1));
    cat.hydration -= per(tr.thirst * (asleep ? 0.4 : 1));
    cat.clean -= per(tr.mess * (asleep ? 0.5 : 1));

    let boreRate = tr.bore * (asleep ? 0 : 1);
    if (s.inventory.tree) boreRate *= 0.75;
    if (s.inventory.feeder && !asleep && !night) boreRate -= 1.2;
    cat.fun -= per(boreRate);

    if (asleep) {
      const regen = 24 * (s.inventory.blanket ? 1.3 : 1) * (dark ? 1.15 : 1);
      cat.energy += per(regen);
    } else {
      cat.energy -= per(tr.tire);
    }

    /* self care: they eat and drink on their own if the bowls are stocked */
    if (!asleep && cat.fullness < 68 && w.food >= 3) {
      const bite = Math.min(3, w.food);
      w.food -= bite;
      cat.fullness += bite * 1.5;
      if (cat.fullness > 99) cat.fullness = 99;
    }
    if (!asleep && cat.hydration < 62 && w.water >= 2) {
      w.water -= 2;
      cat.hydration += 5;
      if (cat.hydration > 99) cat.hydration = 99;
    }

    /* idle grooming keeps the coat ticking over, but only if they are content */
    if (!asleep && cat.fun > 35 && cat.clean < 92 && Math.random() < 0.05) cat.clean += 1.5;

    /* litter box */
    if (!asleep) {
      cat.bladder += 1 + Math.random() * 0.6;
      if (cat.bladder > tr.litterEvery) {
        cat.bladder = 0;
        if (w.litterClean < 22 && Math.random() < 0.55) {
          w.messes.push({ id: 'm' + Math.round(atMs / 1000) + id, x: 0.2 + Math.random() * 0.6, at: atMs });
          events.push(who + ' refused the filthy litter tray and went on the floor.');
          cat.fun -= 4;
        } else {
          w.litterClean -= 9;
          events.push(who + ' used the litter tray.');
        }
      }
    }

    /* bond drifts down only if they are genuinely neglected */
    const avg = NEEDS.reduce((a, n) => a + clamp(cat[n], 0, 100), 0) / NEEDS.length;
    if (avg < 25 && Math.random() < 0.02) cat.xp = Math.max(0, cat.xp - 1);

    for (const n of NEEDS) cat[n] = clamp(cat[n], 0, 100);
    cat.petCharge = clamp(cat.petCharge + 0.9, 0, 100);
  }

  /* litter and water go stale on their own */
  w.litterClean = clamp(w.litterClean - 0.02, 0, 100);
  w.water = clamp(w.water - 0.03, 0, 100);
  w.food = clamp(w.food, 0, 100);
  if (w.messes.length > 6) w.messes = w.messes.slice(-6);

  return events;
}

/* replay everything missed since lastTick. Returns a digest of what happened. */
function catchUp(s) {
  const now = Date.now();
  let elapsed = now - s.lastTick;
  if (elapsed < 0) elapsed = 0;
  const capped = Math.min(elapsed, MAX_CATCHUP_HOURS * 60 * MINUTE);
  const skipped = elapsed - capped;
  const minutes = Math.floor(capped / MINUTE);

  const counts = {};
  let cursor = now - capped;
  for (let i = 0; i < minutes; i++) {
    cursor += MINUTE;
    for (const e of stepMinute(s, cursor)) counts[e] = (counts[e] || 0) + 1;
  }
  s.lastTick = now - (capped - minutes * MINUTE);

  const day = Math.floor((now - s.created) / (24 * 60 * MINUTE)) + 1;
  s.stats.daysCared = Math.max(s.stats.daysCared, day);

  return { awayMs: elapsed, minutes, skipped, counts };
}

/* ---------- derived ---------- */
function catAvg(cat) {
  return NEEDS.reduce((a, n) => a + cat[n], 0) / NEEDS.length;
}

function moodOf(cat) {
  const avg = catAvg(cat);
  if (cat.asleep) return 'sleepy';
  if (avg >= 78) return 'delighted';
  if (avg >= 60) return 'content';
  if (avg >= 42) return 'restless';
  if (avg >= 24) return 'unhappy';
  return 'sulking';
}

function worstNeed(cat) {
  let worst = null;
  for (const n of NEEDS) if (!worst || cat[n] < cat[worst]) worst = n;
  return cat[worst] < 45 ? worst : null;
}

function bondTitle(level) {
  let title = BOND_TITLES[0][1];
  for (const row of BOND_TITLES) if (level >= row[0]) title = row[1];
  return title;
}

function xpNeeded(level) { return 40 + level * 25; }

function grantXp(s, catId, amount) {
  const cat = s.cats[catId];
  cat.xp += amount;
  const out = [];
  while (cat.xp >= xpNeeded(cat.level)) {
    cat.xp -= xpNeeded(cat.level);
    cat.level += 1;
    s.coins += 10;
    out.push(CATS[catId].name + ' reached bond level ' + cat.level + ' (' + bondTitle(cat.level) + '). +10 coins');
  }
  return out;
}

/* ---------- player actions ----------
   Each returns { ok, msg, xp } so the UI can log and animate uniformly. */
const Actions = {
  fillFood(s) {
    if (s.world.food > 88) return { ok: false, msg: 'The bowl is already full.' };
    s.world.food = 100;
    s.stats.meals += 1;
    return { ok: true, msg: 'Kibble poured. Two heads appear from nowhere.' };
  },

  fillWater(s) {
    if (s.world.water > 90) return { ok: false, msg: 'The water is fresh already.' };
    s.world.water = 100;
    return { ok: true, msg: 'Fresh water. Suki will still prefer the tap.' };
  },

  scoop(s) {
    if (s.world.litterClean > 92) return { ok: false, msg: 'The tray is spotless.' };
    s.world.litterClean = 100;
    s.stats.scoops += 1;
    s.coins += 2;
    return { ok: true, msg: 'Litter tray scooped. +2 coins for doing the grim job.' };
  },

  clean(s) {
    if (!s.world.messes.length) return { ok: false, msg: 'Nothing to clean up. For now.' };
    const n = s.world.messes.length;
    s.world.messes = [];
    s.coins += n * 2;
    return { ok: true, msg: 'Cleaned up ' + n + ' little disaster' + (n === 1 ? '' : 's') + '. +' + n * 2 + ' coins' };
  },

  pet(s, catId) {
    const cat = s.cats[catId];
    const name = CATS[catId].name;
    if (cat.asleep) {
      cat.fun = clamp(cat.fun + 1, 0, 100);
      return { ok: true, msg: name + ' purrs in her sleep.', xp: 1 };
    }
    if (cat.petCharge < 18) {
      cat.fun = clamp(cat.fun - 2, 0, 100);
      return { ok: true, msg: name + ' has had enough affection and stalks off.', xp: 0 };
    }
    cat.petCharge -= 22;
    cat.fun = clamp(cat.fun + 5, 0, 100);
    s.stats.pets += 1;
    return { ok: true, msg: name + ' leans into it.', xp: 3 };
  },

  brush(s, catId) {
    const cat = s.cats[catId];
    const name = CATS[catId].name;
    if (cat.clean > 94) return { ok: false, msg: name + ' is immaculate.' };
    cat.clean = clamp(cat.clean + 30, 0, 100);
    cat.fun = clamp(cat.fun + 4, 0, 100);
    if (cat.asleep && Math.random() < 0.5) cat.asleep = false;
    return { ok: true, msg: name + ' got brushed. Fur everywhere except on the cat.', xp: 5 };
  },

  treat(s, catId) {
    if (s.inventory.treat <= 0) return { ok: false, msg: 'No treats left. Check the shop.' };
    const cat = s.cats[catId];
    s.inventory.treat -= 1;
    cat.asleep = false;
    cat.fullness = clamp(cat.fullness + 12, 0, 100);
    cat.fun = clamp(cat.fun + 16, 0, 100);
    return { ok: true, msg: CATS[catId].name + ' inhaled the treat without chewing.', xp: 8 };
  },

  fish(s, catId) {
    if (s.inventory.fish <= 0) return { ok: false, msg: 'No fish dinners in the cupboard.' };
    const cat = s.cats[catId];
    s.inventory.fish -= 1;
    cat.asleep = false;
    cat.fullness = 100;
    cat.fun = clamp(cat.fun + 10, 0, 100);
    cat.hydration = clamp(cat.hydration + 8, 0, 100);
    return { ok: true, msg: CATS[catId].name + ' has been served like royalty.', xp: 14 };
  },

  toggleLights(s) {
    s.lightsOn = !s.lightsOn;
    return { ok: true, msg: s.lightsOn ? 'Lights on.' : 'Lights off. Nap time is now legally binding.' };
  },

  buy(s, itemId) {
    const item = SHOP.find(i => i.id === itemId);
    if (!item) return { ok: false, msg: 'That is not for sale.' };
    if (item.once && s.inventory[itemId]) return { ok: false, msg: 'Already bought.' };
    if (s.coins < item.cost) return { ok: false, msg: 'Not enough coins. Play with them to earn more.' };
    s.coins -= item.cost;
    if (item.once) s.inventory[itemId] = true;
    else s.inventory[itemId] = (s.inventory[itemId] || 0) + (itemId === 'treat' ? 5 : 1);
    return { ok: true, msg: 'Bought ' + item.name + '.' };
  },

  /* result of the feather minigame */
  playResult(s, catId, catches) {
    const cat = s.cats[catId];
    const bonus = s.inventory.wand ? 1.4 : 1;
    cat.fun = clamp(cat.fun + Math.min(45, 6 + catches * 4) * bonus, 0, 100);
    cat.energy = clamp(cat.energy - (5 + catches * 1.5), 0, 100);
    cat.hydration = clamp(cat.hydration - 3, 0, 100);
    cat.asleep = false;
    s.stats.plays += 1;
    const coins = Math.round(catches * 1.5 * bonus);
    s.coins += coins;
    return { ok: true, coins, msg: CATS[catId].name + ' caught the feather ' + catches + ' times. +' + coins + ' coins', xp: 4 + catches };
  },
};
