// Minimal beat-bar combat MVP with continuous labeled segments
const BEATS = 10; // fixed for now

const MOVE_DEFS = {
  attack: { cost: 3, dmg: 6, tag: 'attack' },
  heavy: { cost: 6, dmg: 12, tag: 'heavy' },
  block: { cost: 2, dmg: 0, tag: 'block' },
  breathe: { cost: 2, dmg: 0, tag: 'breathe' }
};

let player = null;
let enemy = null;

let playerPlan = []; // {tag,cost,dmg,start,end}
let enemyPlan = [];

let playerHp = 0;
let enemyHp = 0;

// load html stuff
const els = {
  enemyImg: document.getElementById('enemyImg'),
  enemyName: document.getElementById('enemyName'),
  enemyHpFill: document.getElementById('enemyHpFill'),
  enemyHpText: document.getElementById('enemyHpText'),
  enemyBar: document.getElementById('enemyBar'),
  playerBar: document.getElementById('playerBar'),
  enemySegments: document.getElementById('enemySegments'),
  playerSegments: document.getElementById('playerSegments'),
  beatsUsed: document.getElementById('beatsUsed'),
  beatsMax: document.getElementById('beatsMax'),
  queueText: document.getElementById('queueText'),
  logBox: document.getElementById('logBox'),
  resolveBtn: document.getElementById('resolveBtn'),
  clearBtn: document.getElementById('clearBtn'),
  undoBtn: document.getElementById('undoBtn')
};

async function loadData() {
  const [pRes, eRes] = await Promise.all([
    fetch('player.json'), fetch('enemy_bandit.json')
  ]);
  player = await pRes.json();
  enemy = await eRes.json();

  playerHp = player.hp;
  enemyHp = enemy.hp;

  els.enemyImg.src = enemy.image || '';
  els.enemyImg.alt = enemy.name || 'Enemy';
  els.enemyName.textContent = enemy.name || 'Enemy';
  els.beatsMax.textContent = BEATS;

  makeBeatGrid(els.playerBar);
  makeBeatGrid(els.enemyBar);

  updateHp();
  renderPlans();
  log(`A ${enemy.name} confronts you!`);
}

function makeBeatGrid(container) {
  const seg = container.querySelector('.segments');
  const rail = container.querySelector('.rail');
  container.innerHTML = '';
  for (let i = 0; i < BEATS; i++) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.idx = String(i);
    container.appendChild(cell);
  }
  if (rail) container.appendChild(rail);
  if (seg) container.appendChild(seg);
}

function remainingBeats(plan) {
  const used = plan.reduce((s, m) => s + m.cost, 0);
  return Math.max(0, BEATS - used);
}

function pushMove(sidePlan, tag) {
  const def = MOVE_DEFS[tag];
  if (!def) return false;
  const rem = remainingBeats(sidePlan);
  if (def.cost > rem) {
    warn(`Not enough beats left for ${tag.toUpperCase()} (${def.cost}).`);
    return false;
  }
  let start = 0;
  if (sidePlan.length) {
    const last = sidePlan[sidePlan.length - 1];
    start = last.end;
  }
  const end = start + def.cost;
  sidePlan.push({ tag, cost: def.cost, dmg: def.dmg || 0, start, end });
  return true;
}

function popMove(sidePlan) { sidePlan.pop(); }
function clearPlan(sidePlan) { sidePlan.length = 0; }

function addSegment(container, side, move) {
  const leftPct = (move.start / BEATS) * 100;
  const widthPct = (move.cost / BEATS) * 100;

  const seg = document.createElement('div');
  seg.className = `segment ${side} ${move.tag}`;
  // account for grid gaps roughly; you can refine later with computed styles
  seg.style.left = `${leftPct}%`;
  seg.style.width = `${widthPct}%`;
  const label = move.tag.charAt(0).toUpperCase() + move.tag.slice(1);
  seg.textContent = `${label} (${move.cost})`;
  container.appendChild(seg);
}

function renderPlans() {
  // reset backgrounds (cells are just the tick marks)
  [...els.playerBar.children].forEach(c => {
    if (!c.classList.contains('segments')) c.className = 'cell';
  });
  [...els.enemyBar.children].forEach(c => {
    if (!c.classList.contains('segments')) c.className = 'cell';
  });

  // clear old segments
  els.playerSegments.innerHTML = '';
  els.enemySegments.innerHTML = '';

  // draw continuous labeled segments
  for (const m of playerPlan) addSegment(els.playerSegments, 'player', m);
  for (const m of enemyPlan) addSegment(els.enemySegments, 'enemy', m);

  els.beatsUsed.textContent = (BEATS - remainingBeats(playerPlan)).toString();
  els.queueText.textContent = playerPlan.map(m => `${m.tag}[${m.cost}]`).join(' + ') || '—';
}

function updateHp() {
  const ePct = Math.max(0, enemyHp) / enemy.hp;
  els.enemyHpFill.style.width = `${ePct * 100}%`;
  els.enemyHpText.textContent = `${Math.max(0, Math.ceil(enemyHp))}/${enemy.hp}`;
}

function log(msg) {
  els.logBox.textContent += msg + '\n';
  els.logBox.scrollTop = els.logBox.scrollHeight;
}
function warn(msg) { log(`⚠ ${msg}`); }

function planEnemyTurn() {
  enemyPlan = [];
  let idx = 0;
  const pattern = enemy.ai?.pattern || [];
  const moveBook = enemy.moves || {};
  if (!pattern.length) return;

  while (remainingBeats(enemyPlan) > 0 && idx < 50) {
    const key = pattern[idx % pattern.length];
    const def = moveBook[key];

    if (def) {
      const rem = remainingBeats(enemyPlan);
      if (def.cost <= rem) {
        let start = enemyPlan.length ? enemyPlan[enemyPlan.length - 1].end : 0;
        enemyPlan.push({
          tag: key,
          cost: def.cost,
          dmg: def.dmg || 0,
          start,
          end: start + def.cost
        });
      } else {
        // try a 2-beat filler if defined in JSON (block/breathe), else break
        const fillers = ["block", "breathe"].filter(k => moveBook[k]?.cost === 2);
        const fillerKey = (fillers.length && remainingBeats(enemyPlan) >= 2) ? fillers[Math.floor(Math.random() * fillers.length)] : null;
        if (fillerKey) {
          let start = enemyPlan.length ? enemyPlan[enemyPlan.length - 1].end : 0;
          const f = moveBook[fillerKey];
          enemyPlan.push({ tag: fillerKey, cost: f.cost, dmg: f.dmg || 0, start, end: start + f.cost });
        } else {
          break;
        }
      }
    } else {
      // Unknown key in pattern → skip it
    }
    idx++;
  }
}


function beatsToMap(plan) {
  const arr = Array(BEATS).fill(null);
  for (const m of plan) {
    for (let i = m.start; i < m.end; i++) arr[i] = m;
  }
  return arr;
}

// MVP resolution unchanged for now
function resolveTurn() {
  planEnemyTurn();
  renderPlans(); // show enemy plan for clarity (you can hide before resolve later)

  const pArr = beatsToMap(playerPlan);
  const eArr = beatsToMap(enemyPlan);

  let pDmgTaken = 0;
  let eDmgTaken = 0;

  for (let i = 0; i < BEATS; i++) {
    const pm = pArr[i];
    const em = eArr[i];
    if (!pm && !em) continue;

    if (pm && !em) {
      if (pm.tag === 'attack' || pm.tag === 'heavy') eDmgTaken += pm.dmg;
    } else if (!pm && em) {
      if (em.tag === 'attack' || em.tag === 'heavy') pDmgTaken += em.dmg;
    } else {
      if ((pm.tag === 'attack' || pm.tag === 'heavy') && (em.tag === 'attack' || em.tag === 'heavy')) {
        const pd = Math.floor(pm.dmg * 0.5);
        const ed = Math.floor(em.dmg * 0.5);
        if (pd > 0) eDmgTaken += pd;
        if (ed > 0) pDmgTaken += ed;
        log(`Beat ${i + 1}: ⚔️ Clash! You ${pd > 0 ? `deal ${pd}` : 'deal 0'} / take ${ed > 0 ? ed : 0}.`);
      } else if ((pm.tag === 'attack' || pm.tag === 'heavy') && em.tag === 'block') {
        log(`Beat ${i + 1}: Your strike is blocked.`);
      } else if (pm.tag === 'block' && (em.tag === 'attack' || em.tag === 'heavy')) {
        log(`Beat ${i + 1}: You block the incoming blow.`);
      }
    }
  }

  if (eDmgTaken > 0) log(`→ You deal ${eDmgTaken} total damage.`);
  if (pDmgTaken > 0) log(`→ You take ${pDmgTaken} total damage.`);

  enemyHp -= eDmgTaken;
  playerHp -= pDmgTaken;
  updateHp();

  if (enemyHp <= 0) log(`✅ The ${enemy.name} falls!`);
  else if (playerHp <= 0) log(`💀 You are defeated...`);
  else log(`— Turn ends —`);

  clearPlan(playerPlan);
  renderPlans();
}

function bindUI() {
  document.querySelectorAll('.act').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (pushMove(playerPlan, action)) {
        renderPlans();
      }
    });
  });

  els.undoBtn.addEventListener('click', () => {
    if (playerPlan.length) { popMove(playerPlan); renderPlans(); }
  });

  els.clearBtn.addEventListener('click', () => {
    clearPlan(playerPlan); renderPlans();
  });

  els.resolveBtn.addEventListener('click', () => {
    if (remainingBeats(playerPlan) === BEATS) {
      warn('Queue at least one action before resolving.');
      return;
    }
    resolveTurn();
  });
}

bindUI();
loadData();
