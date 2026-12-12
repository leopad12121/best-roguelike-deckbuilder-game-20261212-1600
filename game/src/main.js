// ASHEN SPIRE — a roguelike deckbuilder.
// Climb a 12-floor spire on a branching map. Fight turn-based card battles
// (energy, draw / discard / exhaust piles, block, strength, vulnerable,
// weak, poison, thorns), draft one of three cards after every fight, buy
// cards and relics in shops, rest to heal or upgrade, gamble on events,
// face elites, and kill the Ashen Warden on the top floor.
// Controls: click a card to play it (attacks hit the selected enemy —
// click an enemy to select it), number keys 1-9 play cards, E or the
// End Turn button ends the turn, click map nodes to climb, M mutes.
// ?seed=N makes the whole run deterministic. ?shot=title|map|combat|boss
// stages a scene for screenshots. No library, no network, canvas 2D only.

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 720;
const params = new URLSearchParams(location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const SEED = Number.isInteger(seedParam) ? seedParam >>> 0 : (Math.random() * 4294967296) >>> 0;
const SHOT = params.get('shot');

// ---------- seeded RNG (mulberry32) ----------
let rngState = SEED || 1;
function rnd() {
  rngState |= 0; rngState = (rngState + 0x6D2B79F5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- card pool ----------
// fields: cost, type, rarity, dmg, hits, block, draw, energy, vuln, weak,
// poison, str, dex, heal, aoe, exhaust, self, gold, thorns, regen, up{}
const C = (name, cost, type, rarity, fx, up) => ({ name, cost, type, rarity, ...fx, up: up || {} });
const CARDS = {
  strike:   C('Ember Strike', 1, 'attack', 'starter', { dmg: 6 }, { dmg: 9 }),
  guard:    C('Ashen Guard', 1, 'skill', 'starter', { block: 5 }, { block: 8 }),
  kindle:   C('Kindle', 1, 'attack', 'starter', { dmg: 4, vuln: 2 }, { dmg: 6, vuln: 3 }),
  cleave:   C('Cleave', 1, 'attack', 'common', { dmg: 5, aoe: 1 }, { dmg: 8 }),
  pommel:   C('Pommel Blow', 1, 'attack', 'common', { dmg: 5, draw: 1 }, { dmg: 7, draw: 2 }),
  shrug:    C('Shrug It Off', 1, 'skill', 'common', { block: 8, draw: 1 }, { block: 11 }),
  twin:     C('Twin Fangs', 1, 'attack', 'common', { dmg: 4, hits: 2 }, { dmg: 5 }),
  venom:    C('Venom Dart', 1, 'attack', 'common', { dmg: 3, poison: 3 }, { poison: 5 }),
  sunder:   C('Sunder', 1, 'attack', 'common', { dmg: 8, weak: 1 }, { dmg: 11 }),
  brace:    C('Brace', 1, 'skill', 'common', { block: 7, dex: 1 }, { block: 10 }),
  surge:    C('Surge', 0, 'skill', 'common', { energy: 1, draw: 1, exhaust: 1 }, { energy: 2 }),
  mend:     C('Ember Mend', 1, 'skill', 'common', { heal: 4, exhaust: 1 }, { heal: 7 }),
  riposte:  C('Riposte', 1, 'attack', 'common', { dmg: 6, block: 6 }, { dmg: 9, block: 9 }),
  heavy:    C('Heavy Blow', 2, 'attack', 'uncommon', { dmg: 14 }, { dmg: 19 }),
  whirl:    C('Whirlwind', 2, 'attack', 'uncommon', { dmg: 7, aoe: 1, hits: 2 }, { dmg: 9 }),
  bulwark:  C('Bulwark', 2, 'skill', 'uncommon', { block: 16 }, { block: 22 }),
  inflame:  C('Inflame', 1, 'power', 'uncommon', { str: 2 }, { str: 3 }),
  footwork: C('Footwork', 1, 'power', 'uncommon', { dex: 2 }, { dex: 3 }),
  toxic:    C('Toxic Cloud', 1, 'skill', 'uncommon', { poison: 4, aoe: 1 }, { poison: 6 }),
  blood:    C('Bloodletting', 0, 'skill', 'uncommon', { energy: 2, self: 3 }, { energy: 3 }),
  offering: C('Offering', 0, 'skill', 'uncommon', { draw: 3, energy: 1, self: 4, exhaust: 1 }, { draw: 4 }),
  barricade:C('Barricade', 2, 'power', 'uncommon', { barricade: 1 }, { cost: 1 }),
  thorns:   C('Thornmail', 1, 'power', 'uncommon', { thorns: 3 }, { thorns: 5 }),
  regen:    C('Slow Regrowth', 1, 'power', 'uncommon', { regen: 2 }, { regen: 3 }),
  execute:  C('Execute', 2, 'attack', 'rare', { dmg: 18, vuln: 2 }, { dmg: 26 }),
  immolate: C('Immolate', 2, 'attack', 'rare', { dmg: 12, aoe: 1, self: 2 }, { dmg: 17 }),
  aegis:    C('Aegis of Dawn', 2, 'skill', 'rare', { block: 14, draw: 2 }, { block: 20, draw: 3 }),
  demon:    C('Demon Form', 3, 'power', 'rare', { strPerTurn: 2 }, { strPerTurn: 3 }),
  catalyst: C('Catalyst', 1, 'skill', 'rare', { poisonMult: 2, exhaust: 1 }, { poisonMult: 3 }),
  greed:    C('Gilded Strike', 1, 'attack', 'rare', { dmg: 8, gold: 12 }, { dmg: 12, gold: 20 }),
};
const POOL = Object.keys(CARDS).filter((id) => CARDS[id].rarity !== 'starter');
function cardDef(inst) {
  const base = CARDS[inst.id];
  if (!inst.up) return base;
  const d = { ...base, ...base.up, name: base.name + '+' };
  return d;
}
function describe(d) {
  const p = [];
  if (d.dmg) p.push(`Deal ${d.dmg} damage${d.hits > 1 ? ' ' + d.hits + ' times' : ''}${d.aoe ? ' to ALL enemies' : ''}.`);
  if (d.block) p.push(`Gain ${d.block} Block.`);
  if (d.vuln) p.push(`Apply ${d.vuln} Vulnerable.`);
  if (d.weak) p.push(`Apply ${d.weak} Weak.`);
  if (d.poison) p.push(`Apply ${d.poison} Poison${d.aoe ? ' to ALL' : ''}.`);
  if (d.poisonMult) p.push(`Multiply Poison x${d.poisonMult}.`);
  if (d.str) p.push(`Gain ${d.str} Strength.`);
  if (d.strPerTurn) p.push(`Gain ${d.strPerTurn} Strength each turn.`);
  if (d.dex) p.push(`Gain ${d.dex} Dexterity.`);
  if (d.thorns) p.push(`Gain ${d.thorns} Thorns.`);
  if (d.regen) p.push(`Heal ${d.regen} each turn.`);
  if (d.barricade) p.push('Block no longer expires.');
  if (d.draw) p.push(`Draw ${d.draw}.`);
  if (d.energy) p.push(`Gain ${d.energy} Energy.`);
  if (d.heal) p.push(`Heal ${d.heal} HP.`);
  if (d.gold) p.push(`Gain ${d.gold} gold.`);
  if (d.self) p.push(`Lose ${d.self} HP.`);
  if (d.exhaust) p.push('Exhaust.');
  return p.join(' ');
}

const RELICS = {
  heart:  { name: 'Ember Heart', icon: '♥', desc: '+10 max HP, heal 10.' },
  lantern:{ name: 'War Lantern', icon: '☀', desc: 'Draw +1 card on turn 1.' },
  whet:   { name: 'Whetstone', icon: '†', desc: 'Start each fight with 1 Strength.' },
  aegisr: { name: 'Cracked Aegis', icon: '⛨', desc: 'Start each fight with 8 Block.' },
  purse:  { name: 'Fat Purse', icon: '◉', desc: '+40% gold from fights.' },
  vial:   { name: 'Blood Vial', icon: '♦', desc: 'Heal 3 HP after each fight.' },
  thornr: { name: 'Bramble Charm', icon: '✿', desc: 'Start each fight with 2 Thorns.' },
  anchor: { name: 'Iron Anchor', icon: '⚓', desc: '+1 Energy every 3rd turn.' },
};
const RELIC_IDS = Object.keys(RELICS);

// ---------- enemies ----------
// moves: [kind, value, weight] kind: atk, multi, block, buff(str), weak, vuln, poison
const ENEMIES = {
  slime:   { name: 'Cinder Slime', hp: [24, 30], hue: 18, shape: 'blob',
             moves: [['atk', 7, 3], ['weak', 1, 1], ['block', 6, 1]] },
  cultist: { name: 'Ash Cultist', hp: [26, 32], hue: 275, shape: 'robe',
             moves: [['buff', 2, 1], ['atk', 6, 3], ['vuln', 1, 1]] },
  imp:     { name: 'Soot Imp', hp: [18, 24], hue: 0, shape: 'imp',
             moves: [['multi', 3, 2], ['atk', 8, 2], ['poison', 2, 1]] },
  brute:   { name: ' slag Brute'.trim(), hp: [42, 50], hue: 32, shape: 'brute',
             moves: [['atk', 11, 3], ['block', 10, 1], ['buff', 1, 1]] },
  wraith:  { name: 'Pale Wraith', hp: [30, 36], hue: 200, shape: 'wraith',
             moves: [['atk', 9, 2], ['weak', 2, 1], ['vuln', 2, 1]] },
  knight:  { name: 'Rusted Knight', hp: [48, 56], hue: 45, shape: 'knight',
             moves: [['atk', 10, 3], ['block', 12, 2], ['multi', 4, 1]] },
  elite1:  { name: 'Gorehorn, the Gate', hp: [78, 86], hue: 350, shape: 'brute', elite: 1,
             moves: [['atk', 14, 3], ['multi', 5, 2], ['buff', 2, 1]] },
  elite2:  { name: 'The Pale Abbess', hp: [70, 78], hue: 260, shape: 'wraith', elite: 1,
             moves: [['atk', 12, 2], ['vuln', 2, 1], ['poison', 3, 1], ['block', 14, 1]] },
  boss:    { name: 'THE ASHEN WARDEN', hp: [150, 150], hue: 15, shape: 'warden', boss: 1,
             moves: [['atk', 16, 3], ['multi', 6, 2], ['buff', 2, 1], ['weak', 2, 1], ['block', 18, 1]] },
};

// ---------- run state ----------
let screen = 'title'; // title | map | combat | reward | shop | rest | event | over | win
let run = null, combat = null, mouse = { x: 0, y: 0 }, buttons = [], floaters = [], particles = [];
let muted = false, log = [], shopStock = null, rewardCards = [], eventState = null, restMode = 'menu';
let t0 = performance.now();

function newRun() {
  rngState = SEED || 1;
  const deck = [];
  for (let i = 0; i < 5; i++) deck.push({ id: 'strike', up: 0 });
  for (let i = 0; i < 4; i++) deck.push({ id: 'guard', up: 0 });
  deck.push({ id: 'kindle', up: 0 });
  run = {
    hp: 70, maxHp: 70, gold: 99, deck, relics: [], floor: -1, node: null,
    map: genMap(), kills: 0, elites: 0, score: 0, started: Date.now(),
  };
  screen = 'map';
  log = ['The spire door grinds shut behind you.'];
}
function genMap() {
  const floors = [];
  for (let f = 0; f < 12; f++) {
    const n = f === 11 ? 1 : ri(3, 4);
    const nodes = [];
    for (let i = 0; i < n; i++) {
      let type = 'battle';
      const r = rnd();
      if (f === 11) type = 'boss';
      else if (f === 10) type = 'rest';
      else if (f === 0) type = 'battle';
      else if (r < 0.52) type = 'battle';
      else if (r < 0.66) type = 'event';
      else if (r < 0.76) type = 'rest';
      else if (r < 0.86) type = 'shop';
      else if (f >= 3) type = 'elite';
      nodes.push({ f, i, type, x: 0, y: 0, next: [], done: false });
    }
    floors.push(nodes);
  }
  for (let f = 0; f < 11; f++) {
    const cur = floors[f], nxt = floors[f + 1];
    cur.forEach((node, i) => {
      const frac = cur.length === 1 ? 0.5 : i / (cur.length - 1);
      const cand = nxt.map((m, j) => ({ j, d: Math.abs((nxt.length === 1 ? 0.5 : j / (nxt.length - 1)) - frac) }))
        .sort((a, b) => a.d - b.d);
      node.next.push(cand[0].j);
      if (cand[1] && rnd() < 0.55) node.next.push(cand[1].j);
      node.next = [...new Set(node.next)].sort();
    });
    // every next node reachable
    nxt.forEach((m, j) => {
      if (!cur.some((node) => node.next.includes(j))) {
        const frac = nxt.length === 1 ? 0.5 : j / (nxt.length - 1);
        let best = 0, bd = 9;
        cur.forEach((node, i) => { const d = Math.abs(i / Math.max(1, cur.length - 1) - frac); if (d < bd) { bd = d; best = i; } });
        cur[best].next.push(j); cur[best].next.sort();
      }
    });
  }
  floors.forEach((nodes, f) => nodes.forEach((node, i) => {
    node.x = 200 + f * 82;
    node.y = nodes.length === 1 ? 360 : 170 + (380 * i) / (nodes.length - 1) + ri(-14, 14);
  }));
  return floors;
}
function reachable(node) {
  if (run.floor === -1) return node.f === 0;
  if (node.f !== run.floor + 1) return false;
  return run.map[run.floor][run.node].next.includes(node.i);
}

// ---------- combat ----------
function startCombat(kind) {
  const f = run.floor;
  let ids;
  if (kind === 'boss') ids = ['boss'];
  else if (kind === 'elite') ids = [pick(['elite1', 'elite2'])];
  else {
    const pool = f < 2 ? ['slime', 'imp', 'cultist'] : f < 6 ? ['slime', 'cultist', 'imp', 'wraith', 'brute'] : ['brute', 'wraith', 'knight', 'cultist'];
    ids = rnd() < 0.45 && f >= 1 ? [pick(pool), pick(pool)] : [pick(pool)];
  }
  const scale = 1 + f * 0.045;
  const enemies = ids.map((id, k) => {
    const e = ENEMIES[id];
    const hp = Math.round(ri(e.hp[0], e.hp[1]) * (e.boss || e.elite ? 1 : scale));
    return { id, name: e.name, hp, maxHp: hp, block: 0, str: 0, vuln: 0, weak: 0, poison: 0,
             shape: e.shape, hue: e.hue, elite: !!e.elite, boss: !!e.boss, intent: null, shake: 0, x: 0 };
  });
  combat = {
    kind, enemies, target: 0, turn: 0, energy: 0, block: 0, str: 0, dex: 0, thorns: 0,
    regen: 0, strPerTurn: 0, barricade: 0, weak: 0, vuln: 0, poison: 0,
    drawPile: shuffle(run.deck.map((c) => ({ ...c }))), hand: [], discard: [], exhaust: [],
    over: false, won: false, msg: '',
  };
  if (run.relics.includes('whet')) combat.str += 1;
  if (run.relics.includes('aegisr')) combat.block += 8;
  if (run.relics.includes('thornr')) combat.thorns += 2;
  enemies.forEach((e) => rollIntent(e));
  screen = 'combat';
  startTurn();
  log.push(kind === 'boss' ? 'The Ashen Warden rises from the throne of cinders.' :
           enemies.map((e) => e.name).join(' and ') + ' block the way.');
}
function rollIntent(e) {
  const moves = ENEMIES[e.id].moves;
  let tot = 0; moves.forEach((m) => { tot += m[2]; });
  let r = rnd() * tot;
  for (const m of moves) { r -= m[2]; if (r <= 0) { e.intent = { kind: m[0], val: m[1] }; return; } }
  e.intent = { kind: moves[0][0], val: moves[0][1] };
}
function drawCards(n) {
  for (let i = 0; i < n; i++) {
    if (!combat.drawPile.length) {
      if (!combat.discard.length) return;
      combat.drawPile = shuffle(combat.discard); combat.discard = [];
      floater(150, 560, 'reshuffled', '#cbb');
    }
    if (combat.hand.length < 10) combat.hand.push(combat.drawPile.pop());
  }
}
function startTurn() {
  const c = combat;
  c.turn++;
  if (!c.barricade) c.block = 0;
  c.energy = 3 + (run.relics.includes('anchor') && c.turn % 3 === 0 ? 1 : 0);
  c.str += c.strPerTurn;
  if (c.regen) heal(c.regen);
  if (c.poison > 0) { damagePlayer(c.poison, true); c.poison--; }
  c.enemies.forEach((e) => { if (e.poison > 0 && e.hp > 0) { hurtEnemy(e, e.poison, true); e.poison--; } });
  drawCards(5 + (c.turn === 1 && run.relics.includes('lantern') ? 1 : 0));
  checkCombatEnd();
}
function heal(n) { run.hp = Math.min(run.maxHp, run.hp + n); floater(300, 300, '+' + n + ' HP', '#7e7'); }
function damagePlayer(n, pierce) {
  if (n <= 0) return;
  let left = n;
  if (!pierce && combat.block > 0) { const b = Math.min(combat.block, left); combat.block -= b; left -= b; }
  run.hp -= left;
  floater(300, 330, left > 0 ? '-' + left : 'blocked', left > 0 ? '#f66' : '#9cf');
  burst(300, 360, '#f84', 10);
  if (run.hp <= 0) { run.hp = 0; combat.over = true; combat.won = false; screen = 'over'; }
}
function hurtEnemy(e, n, pierce) {
  let left = n;
  if (!pierce && e.block > 0) { const b = Math.min(e.block, left); e.block -= b; left -= b; }
  e.hp -= left; e.shake = 8;
  floater(e.x, 300, left > 0 ? '-' + left : 'blocked', left > 0 ? '#fd6' : '#9cf');
  burst(e.x, 360, '#fa4', 12);
  if (e.hp <= 0) { e.hp = 0; run.kills++; burst(e.x, 360, '#fff', 26); }
}
function playCard(idx) {
  const c = combat;
  if (!c || c.over || idx >= c.hand.length) return;
  const inst = c.hand[idx], d = cardDef(inst);
  if (d.cost > c.energy) { c.msg = 'Not enough energy.'; beep(140, 0.08); return; }
  c.energy -= d.cost;
  c.hand.splice(idx, 1);
  const targets = d.aoe ? c.enemies.filter((e) => e.hp > 0)
    : [c.enemies[c.target] && c.enemies[c.target].hp > 0 ? c.enemies[c.target] : c.enemies.find((e) => e.hp > 0)].filter(Boolean);
  if (d.dmg) {
    const hits = d.hits || 1;
    for (let h = 0; h < hits; h++) for (const e of targets) {
      let dmg = d.dmg + c.str;
      if (c.weak) dmg = Math.floor(dmg * 0.75);
      if (e.vuln) dmg = Math.floor(dmg * 1.5);
      hurtEnemy(e, Math.max(0, dmg));
    }
  }
  for (const e of targets) {
    if (d.vuln) e.vuln += d.vuln;
    if (d.weak) e.weak += d.weak;
    if (d.poison) e.poison += d.poison;
    if (d.poisonMult && e.poison) e.poison *= d.poisonMult;
  }
  if (d.block) c.block += d.block + c.dex;
  if (d.str) c.str += d.str;
  if (d.strPerTurn) c.strPerTurn += d.strPerTurn;
  if (d.dex) c.dex += d.dex;
  if (d.thorns) c.thorns += d.thorns;
  if (d.regen) c.regen += d.regen;
  if (d.barricade) c.barricade = 1;
  if (d.energy) c.energy += d.energy;
  if (d.heal) heal(d.heal);
  if (d.gold) { run.gold += d.gold; floater(640, 90, '+' + d.gold + ' gold', '#fd6'); }
  if (d.self) damagePlayer(d.self, true);
  if (d.draw) drawCards(d.draw);
  (d.exhaust || d.type === 'power' ? c.exhaust : c.discard).push(inst);
  log.push('Played ' + d.name + '.');
  beep(d.type === 'attack' ? 320 : 520, 0.07);
  if (c.enemies[c.target] && c.enemies[c.target].hp <= 0) {
    const alive = c.enemies.findIndex((e) => e.hp > 0);
    if (alive >= 0) c.target = alive;
  }
  checkCombatEnd();
}
function endTurn() {
  const c = combat;
  if (!c || c.over) return;
  c.discard.push(...c.hand); c.hand = [];
  if (c.weak) c.weak--;
  if (c.vuln) c.vuln--;
  for (const e of c.enemies) {
    if (e.hp <= 0 || c.over) continue;
    e.block = 0;
    const it = e.intent;
    if (it.kind === 'atk' || it.kind === 'multi') {
      const hits = it.kind === 'multi' ? 3 : 1;
      for (let h = 0; h < hits; h++) {
        let dmg = it.val + e.str;
        if (e.weak) dmg = Math.floor(dmg * 0.75);
        if (c.vuln) dmg = Math.floor(dmg * 1.5);
        damagePlayer(Math.max(0, dmg));
        if (c.thorns) hurtEnemy(e, c.thorns, true);
        if (c.over) break;
      }
      log.push(e.name + ' attacks.');
    } else if (it.kind === 'block') { e.block += it.val; log.push(e.name + ' fortifies.'); }
    else if (it.kind === 'buff') { e.str += it.val; floater(e.x, 280, '+' + it.val + ' STR', '#f9a'); }
    else if (it.kind === 'weak') { c.weak += it.val; floater(300, 280, 'Weak ' + it.val, '#c9f'); }
    else if (it.kind === 'vuln') { c.vuln += it.val; floater(300, 280, 'Vulnerable ' + it.val, '#f9a'); }
    else if (it.kind === 'poison') { c.poison += it.val; floater(300, 280, 'Poison ' + it.val, '#8e6'); }
    if (e.vuln) e.vuln--;
    if (e.weak) e.weak--;
    rollIntent(e);
  }
  beep(200, 0.09);
  if (!c.over) startTurn();
}
function checkCombatEnd() {
  const c = combat;
  if (!c || c.over) return;
  if (c.enemies.every((e) => e.hp <= 0)) {
    c.over = true; c.won = true;
    let gold = c.kind === 'boss' ? 150 : c.kind === 'elite' ? ri(35, 55) : ri(12, 26);
    if (run.relics.includes('purse')) gold = Math.round(gold * 1.4);
    run.gold += gold;
    run.score += c.kind === 'boss' ? 500 : c.kind === 'elite' ? 150 : 60;
    if (c.kind === 'elite') run.elites++;
    if (run.relics.includes('vial')) heal(3);
    log.push('Victory. +' + gold + ' gold.');
    if (c.kind === 'boss') { run.score += run.hp * 5 + run.gold; screen = 'win'; return; }
    rewardCards = draftChoices(c.kind === 'elite');
    screen = 'reward';
    rewardCards.gold = gold;
    rewardCards.relic = c.kind === 'elite' ? gainRelic() : null;
  }
}
function draftChoices(elite) {
  const out = [];
  const seen = new Set();
  while (out.length < 3) {
    const r = rnd();
    const want = elite ? (r < 0.35 ? 'rare' : r < 0.8 ? 'uncommon' : 'common')
                       : (r < 0.08 ? 'rare' : r < 0.38 ? 'uncommon' : 'common');
    const id = pick(POOL.filter((x) => CARDS[x].rarity === want));
    if (seen.has(id)) continue;
    seen.add(id); out.push({ id, up: 0 });
  }
  return out;
}
function gainRelic() {
  const left = RELIC_IDS.filter((id) => !run.relics.includes(id));
  if (!left.length) { run.gold += 50; return null; }
  const id = pick(left);
  run.relics.push(id);
  if (id === 'heart') { run.maxHp += 10; heal(10); }
  return id;
}

// ---------- non-combat nodes ----------
function enterNode(node) {
  run.floor = node.f; run.node = node.i; node.done = true;
  run.score += 25;
  if (node.type === 'battle' || node.type === 'elite' || node.type === 'boss') startCombat(node.type);
  else if (node.type === 'shop') {
    shopStock = {
      cards: draftChoices(false).concat(draftChoices(false)).slice(0, 5)
        .map((c) => ({ ...c, price: CARDS[c.id].rarity === 'rare' ? ri(140, 175) : CARDS[c.id].rarity === 'uncommon' ? ri(65, 90) : ri(40, 60), sold: false })),
      relic: (() => { const left = RELIC_IDS.filter((id) => !run.relics.includes(id));
                      return left.length ? { id: pick(left), price: ri(130, 170), sold: false } : null; })(),
      removePrice: 75, removed: false,
    };
    screen = 'shop';
  } else if (node.type === 'rest') { restMode = 'menu'; screen = 'rest'; }
  else if (node.type === 'event') {
    eventState = pick([
      { title: 'The Weeping Statue', text: 'A stone saint weeps molten gold. Its bowl is full, and its eyes follow your hands.',
        choices: [ { label: 'Drink from the bowl (+30 gold, lose 6 HP)', fn: () => { run.gold += 30; run.hp = Math.max(1, run.hp - 6); return 'It burns going down. The gold is real.'; } },
                   { label: 'Pray (heal 12)', fn: () => { heal(12); return 'Warmth spreads through your chest.'; } },
                   { label: 'Leave it be', fn: () => 'The eyes close. Probably.' } ] },
      { title: 'A Fallen Knight', text: 'Armor, a snapped sword, and a pack that still smells of bread. Something glints in the pack.',
        choices: [ { label: 'Take the glint (gain a relic, lose 8 HP)', fn: () => { run.hp = Math.max(1, run.hp - 8); const r = gainRelic(); return r ? 'You pry free the ' + RELICS[r].name + '.' : 'Only coins. +50 gold.'; } },
                   { label: 'Take the bread (heal 8)', fn: () => { heal(8); return 'Stale, but honest.'; } },
                   { label: 'Bury him (upgrade a random card)', fn: () => { const c = pick(run.deck.filter((x) => !x.up)) || run.deck[0]; c.up = 1; return cardDef(c).name + ' gleams anew.'; } } ] },
      { title: 'The Gambler\'s Ghost', text: '"Double or nothing," it rattles, shaking dice made of knucklebones. "Fifty gold says you are lucky."',
        choices: [ { label: 'Bet 50 gold', fn: () => { if (run.gold < 50) return 'You cannot cover the bet. It laughs and fades.'; run.gold -= 50; if (rnd() < 0.55) { run.gold += 115; return 'Snake eyes — for him. You collect 115 gold.'; } return 'The dice hate you today.'; } },
                   { label: 'Ask for a blessing (gain a rare card)', fn: () => { const id = pick(POOL.filter((x) => CARDS[x].rarity === 'rare')); run.deck.push({ id, up: 0 }); return 'It presses ' + CARDS[id].name + ' into your deck.'; } },
                   { label: 'Walk away', fn: () => 'Coward, it whispers, fondly.' } ] },
    ]);
    eventState.result = null;
    screen = 'event';
  }
}

// ---------- fx / audio ----------
function floater(x, y, text, color) { floaters.push({ x, y, text, color, life: 1 }); }
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) particles.push({ x, y, vx: (rnd() - 0.5) * 5, vy: -rnd() * 4, life: 1, color });
}
let audio = null;
function beep(freq, dur) {
  if (muted || SHOT) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = freq; o.type = 'triangle';
    g.gain.setValueAtTime(0.06, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* silent */ }
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(s, x, y, size, color, align, bold) {
  ctx.font = (bold ? 'bold ' : '') + size + 'px Georgia, serif';
  ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function wrap(s, x, y, maxW, size, color, lh) {
  ctx.font = size + 'px Georgia, serif'; ctx.fillStyle = color; ctx.textAlign = 'center';
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { ctx.fillText(line, x, yy); yy += lh; line = w; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}
function button(x, y, w, h, label, fn, opts) {
  opts = opts || {};
  const hov = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.fillStyle = opts.disabled ? '#2a2433' : hov ? '#7a3b1e' : '#4a2c1c';
  rr(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = opts.disabled ? '#554' : '#e8a34c'; ctx.lineWidth = 2; ctx.stroke();
  text(label, x + w / 2, y + h / 2, opts.size || 19, opts.disabled ? '#887' : '#ffe9c9', 'center', true);
  if (!opts.disabled) buttons.push({ x, y, w, h, fn });
  return hov;
}
const RARITY = { starter: '#9a8f7a', common: '#b8c4ce', uncommon: '#5fc4d8', rare: '#f2c14e' };
const TYPE_ICON = { attack: '⚔', skill: '⛨', power: '✦' };
function drawCard(inst, x, y, w, h, opts) {
  opts = opts || {};
  const d = cardDef(inst);
  const afford = !combat || screen !== 'combat' || d.cost <= combat.energy;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  if (opts.rot) ctx.rotate(opts.rot);
  ctx.translate(-w / 2, -h / 2);
  ctx.fillStyle = afford ? '#221a2e' : '#191420';
  rr(0, 0, w, h, 12); ctx.fill();
  ctx.strokeStyle = RARITY[d.rarity]; ctx.lineWidth = opts.hover ? 4 : 2.5; ctx.stroke();
  // art band
  const g = ctx.createLinearGradient(0, 34, 0, h * 0.52);
  g.addColorStop(0, d.type === 'attack' ? '#8a2f1b' : d.type === 'skill' ? '#1f4d5a' : '#4b2a6e');
  g.addColorStop(1, '#140e1e');
  ctx.fillStyle = g; rr(8, 36, w - 16, h * 0.4, 8); ctx.fill();
  text(TYPE_ICON[d.type], w / 2, 36 + h * 0.2, h * 0.24, 'rgba(255,235,200,0.9)', 'center');
  // cost orb
  ctx.beginPath(); ctx.arc(20, 20, 16, 0, 7); ctx.fillStyle = afford ? '#e87c2a' : '#5a4632'; ctx.fill();
  ctx.strokeStyle = '#ffe9c9'; ctx.lineWidth = 2; ctx.stroke();
  text(String(d.cost), 20, 21, 19, '#fff', 'center', true);
  text(d.name, w / 2 + 8, 20, Math.min(17, w / 8.2), '#ffe9c9', 'center', true);
  text(d.type + ' · ' + d.rarity, w / 2, h * 0.56, 12.5, RARITY[d.rarity], 'center');
  wrap(describe(d), w / 2, h * 0.66, w - 22, 14.5, afford ? '#e8ddcb' : '#998', 18);
  if (opts.key) text(opts.key, w - 14, h - 14, 13, '#a98', 'center');
  ctx.restore();
}
function hpBar(x, y, w, hp, maxHp, block) {
  ctx.fillStyle = '#1a1220'; rr(x, y, w, 18, 6); ctx.fill();
  const frac = Math.max(0, hp / maxHp);
  ctx.fillStyle = frac > 0.5 ? '#c93b2e' : frac > 0.25 ? '#e07b2a' : '#ff5040';
  if (frac > 0) { rr(x + 1, y + 1, (w - 2) * frac, 16, 5); ctx.fill(); }
  text(hp + ' / ' + maxHp, x + w / 2, y + 10, 13, '#fff', 'center', true);
  if (block > 0) {
    ctx.beginPath(); ctx.arc(x - 4, y + 9, 15, 0, 7); ctx.fillStyle = '#3a6ea8'; ctx.fill();
    ctx.strokeStyle = '#cfe6ff'; ctx.stroke();
    text(String(block), x - 4, y + 10, 14, '#fff', 'center', true);
  }
}
function chips(x, y, list) {
  let cx = x;
  for (const [label, color] of list) {
    ctx.font = 'bold 13px Georgia, serif';
    const w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(10,6,16,0.75)'; rr(cx, y, w, 22, 8); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke();
    text(label, cx + w / 2, y + 12, 13, color, 'center', true);
    cx += w + 6;
  }
}
function background(now) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#160d22'); g.addColorStop(0.55, '#241126'); g.addColorStop(1, '#0b0710');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // moon + spire silhouette
  ctx.beginPath(); ctx.arc(1080, 110, 52, 0, 7); ctx.fillStyle = '#e8d9b0'; ctx.fill();
  ctx.beginPath(); ctx.arc(1064, 98, 44, 0, 7); ctx.fillStyle = '#1b1028'; ctx.fill();
  ctx.fillStyle = '#120a1c';
  ctx.beginPath();
  ctx.moveTo(880, H); ctx.lineTo(980, 240); ctx.lineTo(1010, 150); ctx.lineTo(1040, 240);
  ctx.lineTo(1160, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,170,80,0.85)';
  for (let i = 0; i < 7; i++) ctx.fillRect(1006 + (i % 2) * 14 - 7, 300 + i * 52, 7, 11);
  // ground
  ctx.fillStyle = '#180f1e'; ctx.fillRect(0, 500, W, 220);
  ctx.fillStyle = 'rgba(255,140,60,0.10)'; ctx.fillRect(0, 500, W, 4);
  // drifting embers
  for (let i = 0; i < 40; i++) {
    const ex = (i * 173 + now * 0.012 * (1 + (i % 5))) % W;
    const ey = H - ((i * 97 + now * 0.02 * (1 + (i % 3))) % H);
    ctx.fillStyle = 'rgba(255,' + (140 + (i % 4) * 25) + ',70,' + (0.25 + (i % 3) * 0.2) + ')';
    ctx.fillRect(ex, ey, 3, 3);
  }
}
function topBar() {
  if (!run) return;
  ctx.fillStyle = 'rgba(8,5,14,0.82)'; ctx.fillRect(0, 0, W, 46);
  text('♥ ' + run.hp + '/' + run.maxHp, 24, 24, 19, '#ff8a7a', 'left', true);
  text('◉ ' + run.gold + ' gold', 170, 24, 19, '#f2c14e', 'left', true);
  text('Floor ' + Math.max(0, run.floor + 1) + ' / 12', 330, 24, 19, '#cbb8e8', 'left', true);
  text('Deck ' + run.deck.length, 490, 24, 19, '#b8c4ce', 'left', true);
  text('Score ' + run.score, 610, 24, 19, '#9fd8a8', 'left', true);
  run.relics.forEach((id, i) => {
    const x = 760 + i * 44;
    ctx.beginPath(); ctx.arc(x, 23, 17, 0, 7); ctx.fillStyle = '#2c1e3e'; ctx.fill();
    ctx.strokeStyle = '#f2c14e'; ctx.stroke();
    text(RELICS[id].icon, x, 24, 17, '#ffe9c9', 'center');
    if (Math.abs(mouse.x - x) < 18 && mouse.y < 46)
      text(RELICS[id].name + ' — ' + RELICS[id].desc, 640, 66, 16, '#ffe9c9', 'center');
  });
  text('seed ' + SEED, W - 24, 24, 14, '#776', 'right');
}
function drawFigure(x, y, s, hue, shape, shake) {
  ctx.save();
  ctx.translate(x + (shake ? (rnd() - 0.5) * shake : 0), y);
  ctx.scale(s, s);
  const body = `hsl(${hue},45%,32%)`, dark = `hsl(${hue},50%,18%)`, glow = `hsl(${hue},90%,68%)`;
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath(); ctx.ellipse(0, 78, 52, 12, 0, 0, 7); ctx.fill();
  if (shape === 'blob') {
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 30, 56, 48, 0, 0, 7); ctx.fill();
    ctx.fillStyle = glow; ctx.beginPath(); ctx.ellipse(-14, 8, 20, 12, -0.4, 0, 7); ctx.fill();
  } else if (shape === 'robe' || shape === 'wraith' || shape === 'warden') {
    ctx.fillStyle = shape === 'wraith' ? 'rgba(190,220,255,0.75)' : body;
    ctx.beginPath(); ctx.moveTo(-46, 78); ctx.quadraticCurveTo(-40, -30, 0, -66);
    ctx.quadraticCurveTo(40, -30, 46, 78); ctx.quadraticCurveTo(20, 62, 0, 78);
    ctx.quadraticCurveTo(-20, 62, -46, 78); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(0, -38, 24, 0, 7); ctx.fill();
    if (shape === 'warden') { // horned crown + greatsword
      ctx.strokeStyle = glow; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(-22, -56); ctx.quadraticCurveTo(-52, -84, -40, -104); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(22, -56); ctx.quadraticCurveTo(52, -84, 40, -104); ctx.stroke();
      ctx.strokeStyle = '#d8dee8'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(48, 70); ctx.lineTo(78, -70); ctx.stroke();
      ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(58, 6); ctx.lineTo(82, 22); ctx.stroke();
    }
  } else if (shape === 'imp') {
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 26, 34, 44, 0, 0, 7); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(-72, -34); ctx.lineTo(-24, 34); ctx.fill();
    ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(72, -34); ctx.lineTo(24, 34); ctx.fill();
    ctx.strokeStyle = glow; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-14, -14); ctx.lineTo(-26, -44); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(14, -14); ctx.lineTo(26, -44); ctx.stroke();
  } else { // brute / knight
    ctx.fillStyle = body; rr(-46, -34, 92, 112, 22); ctx.fill();
    ctx.fillStyle = dark; rr(-30, -74, 60, 48, 12); ctx.fill();
    ctx.fillStyle = body; rr(-74, -20, 30, 84, 14); ctx.fill(); rr(44, -20, 30, 84, 14); ctx.fill();
    if (shape === 'knight') {
      ctx.fillStyle = '#c8ccd4'; ctx.fillRect(-26, -52, 52, 7);
      ctx.strokeStyle = '#d8dee8'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(58, 60); ctx.lineTo(92, -52); ctx.stroke();
      ctx.fillStyle = '#8a2f1b'; rr(-52, -6, 34, 66, 8); ctx.fill();
    } else {
      ctx.strokeStyle = glow; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-26, -66); ctx.quadraticCurveTo(-58, -92, -48, -112); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(26, -66); ctx.quadraticCurveTo(58, -92, 48, -112); ctx.stroke();
    }
  }
  // eyes
  ctx.fillStyle = shape === 'wraith' ? '#123' : glow;
  const ey = shape === 'blob' ? 22 : shape === 'imp' ? 6 : -38;
  ctx.beginPath(); ctx.arc(-11, ey, 4.5, 0, 7); ctx.arc(11, ey, 4.5, 0, 7); ctx.fill();
  ctx.restore();
}

// ---------- screens ----------
function drawTitle(now) {
  background(now);
  drawFigure(640, 478, 1.45, 15, 'warden', 0);
  text('ASHEN SPIRE', 640, 150, 84, '#ffe9c9', 'center', true);
  text('a roguelike deckbuilder', 640, 208, 27, '#e8a34c', 'center');
  wrap('Climb 12 floors of a burning spire. Draft your deck card by card, ' +
       'stack Strength, Poison and Thorns, buy relics, gamble with ghosts — ' +
       'and kill the Ashen Warden before the fire takes you.',
       640, 262, 760, 19, '#d8cbb2', 26);
  button(520, 560, 240, 58, 'Begin the Climb', () => { newRun(); beep(440, 0.12); }, { size: 22 });
  text('Click cards to play · 1-9 keys · E ends turn · click an enemy to target it', 640, 660, 16, '#998', 'center');
  text('seed ' + SEED + ' — add ?seed=N to the address for a fixed run', 640, 690, 14, '#776', 'center');
}
const NODE_STYLE = {
  battle: ['⚔', '#c9553e', 'Battle'], elite: ['☠', '#e03e6e', 'Elite'], boss: ['♛', '#f2c14e', 'Boss'],
  rest: ['☾', '#5fc4d8', 'Rest'], shop: ['◉', '#f2c14e', 'Shop'], event: ['?', '#b48ce8', 'Event'],
};
function drawMap(now) {
  background(now); topBar();
  text('Choose your path up the spire', 640, 82, 30, '#ffe9c9', 'center', true);
  // paths
  run.map.forEach((nodes, f) => {
    if (f >= 11) return;
    nodes.forEach((node) => node.next.forEach((j) => {
      const m = run.map[f + 1][j];
      const active = run.floor === f && run.node === node.i;
      ctx.strokeStyle = active ? 'rgba(255,190,90,0.95)' : node.done ? 'rgba(200,160,110,0.5)' : 'rgba(150,130,170,0.35)';
      ctx.lineWidth = active ? 3.5 : 2;
      ctx.setLineDash(active ? [] : [5, 6]);
      ctx.beginPath(); ctx.moveTo(node.x, node.y); ctx.lineTo(m.x, m.y); ctx.stroke();
      ctx.setLineDash([]);
    }));
  });
  run.map.flat().forEach((node) => {
    const [icon, color, label] = NODE_STYLE[node.type];
    const can = reachable(node);
    const hov = can && Math.hypot(mouse.x - node.x, mouse.y - node.y) < 30;
    const r = node.type === 'boss' ? 34 : 25;
    ctx.beginPath(); ctx.arc(node.x, node.y, r + (hov ? 4 : 0), 0, 7);
    ctx.fillStyle = node.done ? '#3a2c1c' : can ? '#2c1e3e' : '#1c1428'; ctx.fill();
    ctx.strokeStyle = can ? color : '#554a66'; ctx.lineWidth = can ? 3.5 : 2; ctx.stroke();
    text(icon, node.x, node.y + 1, node.type === 'boss' ? 30 : 23, can || node.done ? color : '#776a8a', 'center', true);
    if (run.floor === node.f && run.node === node.i)
      text('▲ you', node.x, node.y - r - 14, 15, '#ffe9c9', 'center', true);
    if (hov) text(label + ' — floor ' + (node.f + 1), node.x, node.y + r + 18, 16, '#ffe9c9', 'center', true);
    if (can) buttons.push({ x: node.x - 30, y: node.y - 30, w: 60, h: 60, fn: () => enterNode(node) });
  });
  text('⚔ battle   ☠ elite (relic!)   ☾ rest / upgrade   ◉ shop   ? event   ♛ the Warden', 640, 680, 17, '#b8a888', 'center');
  if (log.length) text(log[log.length - 1], 640, 646, 16, '#998', 'center');
}
function intentLabel(e) {
  const it = e.intent;
  if (it.kind === 'atk') return '⚔ ' + Math.max(0, it.val + e.str);
  if (it.kind === 'multi') return '⚔ ' + Math.max(0, it.val + e.str) + '×3';
  if (it.kind === 'block') return '⛨ ' + it.val;
  if (it.kind === 'buff') return '✦ +' + it.val + ' STR';
  if (it.kind === 'weak') return '☁ Weak ' + it.val;
  if (it.kind === 'vuln') return '◎ Vuln ' + it.val;
  return '☠ Poison ' + it.val;
}
function drawCombat(now) {
  background(now); topBar();
  const c = combat;
  text(c.kind === 'boss' ? 'THE ASHEN WARDEN' : c.kind === 'elite' ? 'ELITE FIGHT' : 'Floor ' + (run.floor + 1) + ' — turn ' + c.turn,
       640, 76, 26, '#ffe9c9', 'center', true);
  // player
  drawFigure(280, 348, 1.18, 210, 'robe', 0);
  text('You, the Ember Knight', 280, 452, 17, '#cfe0ff', 'center', true);
  hpBar(185, 464, 190, run.hp, run.maxHp, c.block);
  const pchips = [];
  if (c.str) pchips.push(['STR ' + c.str, '#f9a']);
  if (c.dex) pchips.push(['DEX ' + c.dex, '#9fd8a8']);
  if (c.thorns) pchips.push(['Thorns ' + c.thorns, '#8e6']);
  if (c.regen) pchips.push(['Regen ' + c.regen, '#7e7']);
  if (c.strPerTurn) pchips.push(['Demon +' + c.strPerTurn, '#f66']);
  if (c.barricade) pchips.push(['Barricade', '#9cf']);
  if (c.weak) pchips.push(['Weak ' + c.weak, '#c9f']);
  if (c.vuln) pchips.push(['Vuln ' + c.vuln, '#f9a']);
  if (c.poison) pchips.push(['Poison ' + c.poison, '#8e6']);
  chips(185, 490, pchips);
  // energy orbs
  for (let i = 0; i < Math.max(3, c.energy); i++) {
    ctx.beginPath(); ctx.arc(96 + i * 40, 640, 17, 0, 7);
    ctx.fillStyle = i < c.energy ? '#e87c2a' : '#33261e'; ctx.fill();
    ctx.strokeStyle = '#ffe9c9'; ctx.lineWidth = 2; ctx.stroke();
    if (i < c.energy) text('◆', 96 + i * 40, 641, 15, '#fff7e0', 'center');
  }
  text('Energy ' + c.energy, 96, 682, 16, '#f2c14e', 'left', true);
  text('Draw ' + c.drawPile.length + ' · Discard ' + c.discard.length + ' · Exhaust ' + c.exhaust.length,
       40, 600, 15, '#a99', 'left');
  // enemies
  const alive = c.enemies;
  alive.forEach((e, i) => {
    e.x = alive.length === 1 ? 920 : 800 + i * 250;
    if (e.hp <= 0) { text('✝', e.x, 348, 44, '#665', 'center'); return; }
    if (c.target === i) {
      ctx.strokeStyle = 'rgba(255,210,90,0.9)'; ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
      ctx.beginPath(); ctx.ellipse(e.x, 348, 100, 128, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      text('▼ target', e.x, 196, 15, '#ffd65a', 'center', true);
    }
    drawFigure(e.x, 348, e.boss ? 1.55 : e.elite ? 1.3 : 1.12, e.hue, e.shape, e.shake);
    if (e.shake) e.shake--;
    text(e.name, e.x, 452, 17, '#ffd9c9', 'center', true);
    hpBar(e.x - 95, 464, 190, e.hp, e.maxHp, e.block);
    // intent bubble
    ctx.fillStyle = 'rgba(20,10,24,0.88)'; rr(e.x - 62, 210, 124, 34, 10); ctx.fill();
    ctx.strokeStyle = '#e8a34c'; ctx.lineWidth = 1.5; ctx.stroke();
    text(intentLabel(e), e.x, 228, 17, '#ffe9c9', 'center', true);
    const echips = [];
    if (e.str) echips.push(['STR ' + e.str, '#f9a']);
    if (e.vuln) echips.push(['Vuln ' + e.vuln, '#f9a']);
    if (e.weak) echips.push(['Weak ' + e.weak, '#c9f']);
    if (e.poison) echips.push(['Poison ' + e.poison, '#8e6']);
    chips(e.x - 70, 490, echips);
    buttons.push({ x: e.x - 100, y: 210, w: 200, h: 260, fn: () => { c.target = i; beep(700, 0.05); } });
  });
  // hand
  const n = c.hand.length, cw = 158, chh = 222;
  const spread = Math.min(132, n > 1 ? 760 / n : 132);
  const x0 = 640 - ((n - 1) * spread) / 2 - cw / 2;
  let hoverIdx = -1;
  c.hand.forEach((inst, i) => {
    const x = x0 + i * spread, y = 486;
    if (mouse.x >= x && mouse.x <= x + cw && mouse.y >= y - 40 && mouse.y <= y + chh) hoverIdx = i;
  });
  c.hand.forEach((inst, i) => {
    if (i === hoverIdx) return;
    const x = x0 + i * spread, y = 492 + Math.abs(i - (n - 1) / 2) * 7;
    drawCard(inst, x, y, cw, chh, { rot: (i - (n - 1) / 2) * 0.035, key: String(i + 1) });
    buttons.push({ x, y: y - 6, w: cw, h: chh, fn: () => playCard(i) });
  });
  if (hoverIdx >= 0) {
    const x = x0 + hoverIdx * spread;
    drawCard(c.hand[hoverIdx], x - 14, 408, cw + 28, chh + 40, { hover: true, key: String(hoverIdx + 1) });
    buttons.push({ x: x - 14, y: 408, w: cw + 28, h: chh + 40, fn: () => playCard(hoverIdx) });
  }
  button(1112, 606, 148, 54, 'End Turn (E)', endTurn, { size: 18 });
  if (c.msg) { text(c.msg, 640, 118, 18, '#f99', 'center', true); }
  if (log.length) text(log[log.length - 1], 640, 146, 15, 'rgba(210,190,160,0.75)', 'center');
}
function drawReward(now) {
  background(now); topBar();
  text('Victory!', 640, 120, 52, '#ffe9c9', 'center', true);
  text('+' + (rewardCards.gold || 0) + ' gold' +
       (rewardCards.relic ? ' · relic gained: ' + RELICS[rewardCards.relic].name + ' (' + RELICS[rewardCards.relic].desc + ')' : ''),
       640, 172, 20, '#f2c14e', 'center');
  text('Draft one card into your deck:', 640, 216, 21, '#d8cbb2', 'center');
  rewardCards.forEach((inst, i) => {
    const x = 330 + i * 230, y = 250;
    const hov = mouse.x >= x && mouse.x <= x + 190 && mouse.y >= y && mouse.y <= y + 268;
    drawCard(inst, x, y - (hov ? 12 : 0), 190, 268, { hover: hov });
    buttons.push({ x, y, w: 190, h: 268, fn: () => {
      run.deck.push({ ...inst }); log.push('Drafted ' + CARDS[inst.id].name + '.');
      screen = 'map'; beep(600, 0.1);
    } });
  });
  button(565, 556, 150, 50, 'Skip', () => { screen = 'map'; });
}
function drawShop(now) {
  background(now); topBar();
  text('The Ash Merchant', 640, 96, 40, '#ffe9c9', 'center', true);
  text('"No refunds. The spire eats receipts."', 640, 140, 18, '#b8a888', 'center');
  shopStock.cards.forEach((inst, i) => {
    const x = 92 + i * 228, y = 176;
    if (inst.sold) { text('SOLD', x + 95, y + 130, 26, '#776', 'center', true); return; }
    const hov = mouse.x >= x && mouse.x <= x + 190 && mouse.y >= y && mouse.y <= y + 268;
    drawCard(inst, x, y - (hov ? 8 : 0), 190, 268, { hover: hov });
    button(x + 35, y + 282, 120, 42, '◉ ' + inst.price, () => {
      run.gold -= inst.price; inst.sold = true; run.deck.push({ id: inst.id, up: 0 });
      log.push('Bought ' + CARDS[inst.id].name + '.'); beep(800, 0.09);
    }, { disabled: run.gold < inst.price, size: 18 });
  });
  const r = shopStock.relic;
  if (r && !r.sold) {
    text(RELICS[r.id].icon + ' ' + RELICS[r.id].name + ' — ' + RELICS[r.id].desc, 360, 590, 19, '#ffe9c9', 'center');
    button(300, 616, 120, 42, '◉ ' + r.price, () => {
      run.gold -= r.price; r.sold = true; run.relics.push(r.id);
      if (r.id === 'heart') { run.maxHp += 10; heal(10); }
      beep(900, 0.1);
    }, { disabled: run.gold < r.price, size: 18 });
  }
  if (!shopStock.removed) {
    text('Card removal service', 880, 590, 19, '#ffe9c9', 'center');
    button(820, 616, 120, 42, '◉ ' + shopStock.removePrice, () => { restMode = 'remove'; }, 
           { disabled: run.gold < shopStock.removePrice, size: 18 });
    if (restMode === 'remove') drawDeckPicker('Choose a card to remove forever', (inst, i) => {
      run.gold -= shopStock.removePrice; shopStock.removed = true;
      log.push('Removed ' + cardDef(run.deck[i]).name + ' from the deck.');
      run.deck.splice(i, 1); restMode = 'menu'; beep(300, 0.1);
    });
  }
  button(1112, 616, 148, 50, 'Leave ▸', () => { screen = 'map'; restMode = 'menu'; });
}
function drawDeckPicker(title, onPick) {
  ctx.fillStyle = 'rgba(5,3,10,0.92)'; ctx.fillRect(60, 60, W - 120, H - 120);
  ctx.strokeStyle = '#e8a34c'; ctx.lineWidth = 2; rr(60, 60, W - 120, H - 120, 16); ctx.stroke();
  text(title, 640, 104, 26, '#ffe9c9', 'center', true);
  const per = 6, cw = 158, chh = 222;
  run.deck.forEach((inst, i) => {
    const x = 120 + (i % per) * 178, y = 140 + Math.floor(i / per) * 240;
    if (y + chh > H - 70) return;
    const hov = mouse.x >= x && mouse.x <= x + cw && mouse.y >= y && mouse.y <= y + chh;
    drawCard(inst, x, y - (hov ? 8 : 0), cw, chh, { hover: hov });
    buttons.push({ x, y, w: cw, h: chh, fn: () => onPick(inst, i) });
  });
  button(565, H - 118, 150, 44, 'Cancel', () => { restMode = 'menu'; });
}
function drawRest(now) {
  background(now); topBar();
  text('A quiet landing', 640, 130, 44, '#ffe9c9', 'center', true);
  drawFigure(640, 330, 1.2, 210, 'robe', 0);
  text('Embers drift. For once, nothing is trying to kill you.', 640, 452, 19, '#d8cbb2', 'center');
  if (restMode === 'upgrade') {
    drawDeckPicker('Choose a card to upgrade', (inst) => {
      if (!inst.up) { inst.up = 1; log.push('Upgraded ' + cardDef(inst).name + '.'); }
      restMode = 'menu'; screen = 'map'; beep(700, 0.12);
    });
    return;
  }
  button(360, 510, 240, 58, 'Rest — heal ' + Math.floor(run.maxHp * 0.3), () => {
    heal(Math.floor(run.maxHp * 0.3)); screen = 'map'; beep(520, 0.12);
  }, { size: 19 });
  button(680, 510, 240, 58, 'Smith — upgrade a card', () => { restMode = 'upgrade'; }, { size: 19 });
}
function drawEvent(now) {
  background(now); topBar();
  const ev = eventState;
  text(ev.title, 640, 140, 44, '#e6d5ff', 'center', true);
  wrap(ev.text, 640, 220, 780, 21, '#d8cbb2', 30);
  if (ev.result) {
    wrap(ev.result, 640, 330, 780, 22, '#ffe9c9', 30);
    button(565, 470, 150, 54, 'Climb on ▸', () => { screen = 'map'; });
  } else {
    ev.choices.forEach((ch, i) => {
      button(340, 320 + i * 82, 600, 62, ch.label, () => { ev.result = ch.fn(); beep(560, 0.1); }, { size: 18 });
    });
  }
}
function drawEnd(now, won) {
  background(now); topBar();
  drawFigure(640, 360, 1.6, won ? 45 : 0, won ? 'robe' : 'warden', 0);
  text(won ? 'THE SPIRE FALLS SILENT' : 'THE FIRE TAKES YOU', 640, 140, 54, won ? '#ffe9c9' : '#ff8a7a', 'center', true);
  const mins = Math.max(1, Math.round((Date.now() - run.started) / 60000));
  text((won ? 'The Warden crumbles to ash. Dawn, at last.' : 'Floor ' + (run.floor + 1) + ' claims another ember knight.'),
       640, 196, 21, '#d8cbb2', 'center');
  text('Score ' + run.score + ' · Kills ' + run.kills + ' · Elites ' + run.elites +
       ' · Deck ' + run.deck.length + ' cards · Relics ' + run.relics.length + ' · ' + mins + ' min',
       640, 500, 21, '#f2c14e', 'center', true);
  button(520, 556, 240, 58, 'Climb Again', () => { screen = 'title'; run = null; }, { size: 21 });
}

// ---------- input ----------
function canvasPos(ev) {
  const r = cv.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height };
}
cv.addEventListener('mousemove', (ev) => { mouse = canvasPos(ev); });
cv.addEventListener('click', (ev) => {
  mouse = canvasPos(ev);
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) { b.fn(); return; }
  }
});
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'm' || ev.key === 'M') muted = !muted;
  if (screen === 'title' && (ev.key === 'Enter' || ev.key === ' ')) newRun();
  if (screen === 'combat') {
    if (ev.key === 'e' || ev.key === 'E') endTurn();
    const n = Number.parseInt(ev.key, 10);
    if (n >= 1 && n <= 9) playCard(n - 1);
  }
});

// ---------- shot staging ----------
function stageShot() {
  if (!SHOT) return;
  if (SHOT === 'title') { screen = 'title'; return; }
  newRun();
  if (SHOT === 'map') { run.floor = 2; run.node = 1; run.map[0][1].done = true; run.map[1][1].done = true; run.map[2][1].done = true; run.gold = 214; run.relics = ['lantern', 'whet']; return; }
  if (SHOT === 'combat') {
    run.floor = 4; run.node = 0; run.relics = ['lantern', 'whet']; run.gold = 187;
    startCombat('battle');
    combat.enemies = combat.enemies.slice(0, 1);
    const e2 = { id: 'wraith', name: 'Pale Wraith', hp: 21, maxHp: 34, block: 0, str: 0, vuln: 2, weak: 0,
                 poison: 4, shape: 'wraith', hue: 200, elite: false, boss: false, intent: { kind: 'atk', val: 9 }, shake: 0, x: 0 };
    combat.enemies[0].vuln = 1; combat.enemies.push(e2);
    combat.hand = [{ id: 'execute', up: 1 }, { id: 'bulwark', up: 0 }, { id: 'toxic', up: 0 },
                   { id: 'inflame', up: 0 }, { id: 'pommel', up: 1 }, { id: 'surge', up: 0 }];
    combat.block = 9; combat.str = 2; combat.energy = 3; run.hp = 54;
    mouse = { x: 640, y: 560 };
    return;
  }
  if (SHOT === 'boss') {
    run.floor = 11; run.node = 0; run.relics = ['heart', 'lantern', 'whet', 'thornr', 'anchor'];
    run.maxHp = 80; run.hp = 63; run.gold = 342;
    run.deck.push({ id: 'demon', up: 1 }, { id: 'immolate', up: 0 }, { id: 'aegis', up: 1 });
    startCombat('boss');
    combat.enemies[0].hp = 96; combat.enemies[0].vuln = 3; combat.enemies[0].poison = 6; combat.enemies[0].str = 2;
    combat.hand = [{ id: 'demon', up: 1 }, { id: 'immolate', up: 0 }, { id: 'aegis', up: 1 },
                   { id: 'twin', up: 1 }, { id: 'catalyst', up: 0 }];
    combat.block = 14; combat.str = 4; combat.thorns = 2; combat.energy = 4;
    mouse = { x: 640, y: 560 };
  }
}
stageShot();

// ---------- main loop ----------
function frame(now) {
  buttons = [];
  const t = now - t0;
  if (screen === 'title') drawTitle(t);
  else if (screen === 'map') drawMap(t);
  else if (screen === 'combat') drawCombat(t);
  else if (screen === 'reward') drawReward(t);
  else if (screen === 'shop') drawShop(t);
  else if (screen === 'rest') drawRest(t);
  else if (screen === 'event') drawEvent(t);
  else if (screen === 'over') drawEnd(t, false);
  else if (screen === 'win') drawEnd(t, true);
  // particles + floaters
  particles = particles.filter((p) => p.life > 0);
  for (const p of particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= 0.03;
    ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
    ctx.fillRect(p.x, p.y, 4, 4);
  }
  ctx.globalAlpha = 1;
  floaters = floaters.filter((f) => f.life > 0);
  for (const f of floaters) {
    f.y -= 0.9; f.life -= 0.016;
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.6));
    text(f.text, f.x, f.y, 24, f.color, 'center', true);
  }
  ctx.globalAlpha = 1;
  if (SHOT) { window.__shotReady = true; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
