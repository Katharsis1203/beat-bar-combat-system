// Minimal beat-bar combat MVP
// Assumes you run via a local server so fetch() can load JSON files.
// e.g., `python -m http.server` in this folder.

const BEATS = 10; // for now fixed

// Simple move dictionary (you can externalize later if you want)
const MOVE_DEFS = {
  attack: { cost: 3, dmg: 6, tag: 'attack' },
  heavy:  { cost: 6, dmg: 12, tag: 'heavy' },
  block:  { cost: 2, dmg: 0, tag: 'block' },
  breathe:{ cost: 2, dmg: 0, tag: 'breathe' }
};

// State
let player = null;
let enemy = null;

let playerPlan = []; // array of {tag, cost, start, end}
let enemyPlan  = []; // same schema (generated each turn)

let playerHp = 0;
let enemyHp  = 0;

const els = {
  enemyImg: document.getElementById('enemyImg'),
  enemyName: document.getElementById('enemyName'),
  enemyHpFill: document.getElementById('enemyHpFill'),
  enemyHpText: document.getElementById('enemyHpText'),
  enemyBar: document.getElementById('enemyBar'),
  playerBar: document.getElementById('playerBar'),
  beatsUsed: document.getElementById('beatsUsed'),
  beatsMax: document.getElementById('beatsMax'),
  queueText: document.getElementById('queueText'),
  logBox: document.getElementById('logBox'),
  resolveBtn: document.getElementById('resolveBtn'),
  clearBtn: document.getElementById('clearBtn'),
  undoBtn: document.getElementById('undoBtn')
};

async function loadData() {
  // Swap these with your own files/paths as needed
  const [pRes, eRes] = await Promise.all([
    fetch('player.json'),
    fetch('enemy_bandit.json')
  ]);
  player = await pRes.json();
  enemy  = await eRes.json();

  playerHp = player.hp;
  enemyHp  = enemy.hp;

  // UI init
  els.enemyImg.src = enemy.image || '';
  els.enemyImg.alt = enemy.name || 'Enemy';
  els.enemyName.textContent = enemy.name || 'Enemy';
  els.beatsMax.textContent = BEATS;

  makeBeatGrid(els.playerBar, 'player');
  makeBeatGrid(els.enemyBar, 'enemy');

  updateHp();
  renderPlans();
  log(`A ${enemy.name} confronts you!`);
}

function makeBeatGrid(container, side) {
  container.innerHTML = '';
  for (let i=0;i<BEATS;i++){
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.dataset.idx = String(i);
    container.appendChild(cell);
  }
}

function remainingBeats(plan){
  const used = plan.reduce((s,m)=> s + m.cost, 0);
  return Math.max(0, BEATS - used);
}

function pushMove(sidePlan, tag){
  const def = MOVE_DEFS[tag];
  if(!def) return false;

  const rem = remainingBeats(sidePlan);
  if(def.cost > rem){
    warn(`Not enough beats left for ${tag.toUpperCase()} (${def.cost}).`);
    return false;
  }

  // Pack actions left-to-right by default (simple MVP).
  // You can later allow dragging to place anywhere.
  let start = 0;
  if(sidePlan.length){
    const last = sidePlan[sidePlan.length-1];
    start = last.end; // append after last
  }
  const end = start + def.cost;
  const move = { tag, cost: def.cost, dmg: def.dmg || 0, start, end };
  sidePlan.push(move);
  return true;
}

function popMove(sidePlan){
  sidePlan.pop();
}

function clearPlan(sidePlan){
  sidePlan.length = 0;
}

function renderPlans(){
  // clear fills
  [...els.playerBar.children].forEach(c=> c.className = 'cell');
  [...els.enemyBar.children].forEach(c=> c.className = 'cell');

  // render enemy (hidden fills until resolution, but we show generic blocks after resolve)
  for (const m of enemyPlan){
    for (let i=m.start;i<m.end;i++){
      const cell = els.enemyBar.children[i];
      cell.classList.add(`enemy-${m.tag}`);
      addFill(cell);
    }
  }

  // render player
  for (const m of playerPlan){
    for (let i=m.start;i<m.end;i++){
      const cell = els.playerBar.children[i];
      cell.classList.add(`player-${m.tag}`);
      addFill(cell);
    }
  }

  els.beatsUsed.textContent = (BEATS - remainingBeats(playerPlan)).toString();
  els.queueText.textContent = playerPlan.map(m=>`${m.tag}[${m.cost}]`).join(' + ') || '—';
}

function addFill(cell){
  if(!cell.querySelector('.fill')){
    const f = document.createElement('div');
    f.className = 'fill';
    cell.appendChild(f);
  }
}

function updateHp(){
  const ePct = Math.max(0, enemyHp) / enemy.hp;
  els.enemyHpFill.style.width = `${ePct*100}%`;
  els.enemyHpText.textContent = `${Math.max(0, Math.ceil(enemyHp))}/${enemy.hp}`;
}

function log(msg){
  els.logBox.textContent += msg + '\n';
  els.logBox.scrollTop = els.logBox.scrollHeight;
}

function warn(msg){
  log(`⚠ ${msg}`);
}

// Very simple enemy AI: consume its pattern in order to fill up to 10 beats.
function planEnemyTurn(){
  enemyPlan = [];
  let idx = 0;
  const pattern = enemy.ai?.pattern || ["attack3","attack3","block2","attack3"];
  while (remainingBeats(enemyPlan) > 0 && idx < 50){ // safety
    const token = pattern[idx % pattern.length];
    let tag = 'attack', cost = 3, dmg = MOVE_DEFS.attack.dmg;

    if (token.startsWith('attack3')){ tag='attack'; cost=3; dmg=MOVE_DEFS.attack.dmg; }
    else if (token.startsWith('heavy6')){ tag='heavy'; cost=6; dmg=MOVE_DEFS.heavy.dmg; }
    else if (token.startsWith('block2')){ tag='block'; cost=2; dmg=0; }
    else if (token.startsWith('breathe2')){ tag='breathe'; cost=2; dmg=0; }
    else { tag='attack'; cost=3; dmg=MOVE_DEFS.attack.dmg; }

    // try to push
    const rem = remainingBeats(enemyPlan);
    if (cost <= rem){
      // pack left-to-right
      let start = 0;
      if(enemyPlan.length){
        const last = enemyPlan[enemyPlan.length-1];
        start = last.end;
      }
      const end = start + cost;
      enemyPlan.push({ tag, cost, dmg, start, end });
    } else {
      // not enough space; try a 2-beat filler (block or breathe)
      const filler = (rem >= 2) ? (Math.random()<0.5?'block':'breathe') : null;
      if (filler){
        let start = 0;
        if(enemyPlan.length){
          const last = enemyPlan[enemyPlan.length-1];
          start = last.end;
        }
        const end = start + 2;
        enemyPlan.push({ tag:filler, cost:2, dmg:0, start, end });
      } else {
        break;
      }
    }
    idx++;
  }
}

function beatsToMap(plan){
  // returns array length BEATS with tags per beat (null if empty)
  const arr = Array(BEATS).fill(null);
  for (const m of plan){
    for (let i=m.start;i<m.end;i++){
      arr[i] = m; // store the move object (for dmg/tag)
    }
  }
  return arr;
}

// Simple resolution rules for MVP:
// - attack vs empty: deal full dmg
// - heavy vs empty: deal heavy dmg
// - attack vs block (same beat): damage 0, small penalty logged
// - heavy vs block (same beat): damage 0, bigger strain logged
// - attack vs attack (same beat): both deal half dmg (a clash)
// - breathe: no direct effect in MVP (you could reduce fatigue here)
function resolveTurn(){
  planEnemyTurn();
  renderPlans(); // show enemy plan now for clarity in MVP

  const pArr = beatsToMap(playerPlan);
  const eArr = beatsToMap(enemyPlan);

  let pDmgTaken = 0;
  let eDmgTaken = 0;

  for (let i=0;i<BEATS;i++){
    const pm = pArr[i];
    const em = eArr[i];

    if(!pm && !em) continue;

    if (pm && !em){
      if (pm.tag==='attack' || pm.tag==='heavy') eDmgTaken += pm.dmg;
      // block/breathe on empty do nothing
    } else if (!pm && em){
      if (em.tag==='attack' || em.tag==='heavy') pDmgTaken += em.dmg;
    } else {
      // both have something this beat
      if ((pm.tag==='attack' || pm.tag==='heavy') && (em.tag==='attack' || em.tag==='heavy')){
        // simple clash: both half damage (round down)
        const pd = Math.floor(pm.dmg * 0.5);
        const ed = Math.floor(em.dmg * 0.5);
        if (pd>0) eDmgTaken += pd;
        if (ed>0) pDmgTaken += ed;
        log(`Beat ${i+1}: ⚔️ Clash! You ${pd>0?`deal ${pd}`:'deal 0'} / take ${ed>0?ed:0}.`);
      } else if ((pm.tag==='attack' || pm.tag==='heavy') && em.tag==='block'){
        log(`Beat ${i+1}: Your strike is blocked.`);
      } else if (pm.tag==='block' && (em.tag==='attack' || em.tag==='heavy')){
        log(`Beat ${i+1}: You block the incoming blow.`);
      } else {
        // block vs block, breathe vs anything, etc.
      }
    }
  }

  if (eDmgTaken>0) log(`→ You deal ${eDmgTaken} total damage.`);
  if (pDmgTaken>0) log(`→ You take ${pDmgTaken} total damage.`);

  enemyHp -= eDmgTaken;
  playerHp -= pDmgTaken;

  updateHp();

  if (enemyHp <= 0){
    log(`✅ The ${enemy.name} falls!`);
  } else if (playerHp <= 0){
    log(`💀 You are defeated...`);
  } else {
    log(`— Turn ends —`);
  }

  // Reset player plan for next turn; (you could keep unspent beats if you add that rule)
  clearPlan(playerPlan);
  renderPlans();
}

function bindUI(){
  document.querySelectorAll('.act').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const action = btn.dataset.action;
      if (pushMove(playerPlan, action)){
        renderPlans();
      }
    });
  });

  els.undoBtn.addEventListener('click', ()=>{
    if (playerPlan.length){
      popMove(playerPlan);
      renderPlans();
    }
  });

  els.clearBtn.addEventListener('click', ()=>{
    clearPlan(playerPlan);
    renderPlans();
  });

  els.resolveBtn.addEventListener('click', ()=>{
    if (remainingBeats(playerPlan) === BEATS){
      warn('Queue at least one action before resolving.');
      return;
    }
    resolveTurn();
  });
}

bindUI();
loadData();
