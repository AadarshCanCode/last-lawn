// DOM screens and the in-game HUD. All copy is the game's own.
import { PLANTS, LEVELS } from '../game/config.js';

const CARD_KEYS = ['Q', 'W', 'E', 'R', 'T'];
const HOUSES = ['No. 12', 'No. 14', 'No. 16'];
const starStr = n => [0, 1, 2].map(i => `<span class="${i < n ? 'on' : ''}">★</span>`).join('');

export function createHud(h) {
  const ui = document.getElementById('ui');
  ui.innerHTML = `
  <section class="screen shade" id="s-title">
    <div class="kicker">Alder Street · Exit 14</div>
    <h1 class="title">Last<br>Lawn</h1>
    <p class="lede">The interstate emptied hours ago. Now something is coming down the off-ramp. Three houses, three front lawns, and only what you can afford to plant.</p>
    <div class="menu">
      <button class="primary hit" data-a="play">Begin</button>
      <button class="hit" data-a="intro">Watch the arrival</button>
      <button class="hit" data-a="levels">Evenings</button>
    </div>
    <div class="foot">
      <div class="small-actions" style="justify-content:flex-end;margin-bottom:12px">
        <button class="pill hit" data-a="quality">Quality: <b data-q>High</b></button>
        <button class="pill hit" data-a="sound">Sound: <b data-s>On</b></button>
      </div>
      <b>1 2 3</b> cameras · <b>Q–T</b> plants · <b>Space</b> pause<br>Best with headphones.
    </div>
  </section>

  <section class="screen shade" id="s-levels">
    <div class="kicker">Choose an evening</div>
    <h1 class="title" style="font-size:clamp(48px,6vw,84px)">Alder Street</h1>
    <div class="levels"></div>
    <div class="menu" style="margin-top:22px"><button class="hit" data-a="back">Back</button></div>
  </section>

  <section class="hud" id="s-hud">
    <div class="hud-tl">
      <div class="lv"></div><div class="nm"></div>
      <div class="st"><span class="st-text"></span></div>
      <div class="doors">${HOUSES.map((n, i) => `<div class="door" data-h="${i}"><div class="lab"><span>${n}</span><span class="pc">100%</span></div><div class="bar"><i style="width:100%"></i></div></div>`).join('')}</div>
    </div>
    <div class="hud-tr"><div class="budget"><small>$</small><span class="bv">0</span></div><div class="budget-label">Budget · no refunds</div><div class="budget-label par"></div></div>
    <div class="cams">
      <button class="cam hit" data-cam="1"><kbd>1</kbd>Tactical</button>
      <button class="cam hit" data-cam="2"><kbd>2</kbd>Street</button>
      <button class="cam hit" data-cam="3"><kbd>3</kbd>Corner</button>
    </div>
    <div class="cards"></div>
    <div class="actions">
      <button class="go hit" data-a="go">Start the night</button>
      <div class="small-actions">
        <button class="pill hit" data-a="pause">Pause</button>
      </div>
    </div>
    <div class="hint">Pick a plant, then a lawn tile.<br><kbd>Right-click</kbd> or <kbd>Esc</kbd> cancels · <kbd>Enter</kbd> next wave</div>
    <div class="toast"><div class="big"></div><div class="sub"></div></div>
  </section>

  <div class="tags"></div>

  <section class="screen center" id="s-pause">
    <div class="kicker">Paused</div>
    <h1 class="title" style="font-size:clamp(48px,6vw,90px)">Hold still</h1>
    <div class="menu" style="align-items:center;margin-top:26px">
      <button class="primary hit" data-a="resume">Resume</button>
      <button class="hit" data-a="restart">Restart evening</button>
      <button class="hit" data-a="quit">Choose evening</button>
      <button class="hit" data-a="quality">Quality: <b data-q>High</b></button>
      <button class="hit" data-a="sound">Sound: <b data-s>On</b></button>
    </div>
  </section>

  <section class="screen center result" id="s-result">
    <div class="kicker rk"></div>
    <h1 class="title rt"></h1>
    <div class="stars rs"></div>
    <div class="line rl1"></div>
    <div class="line rl2"></div>
    <div class="row menu" style="flex-direction:row;align-items:center"></div>
  </section>

  <section class="cine" id="s-cine">
    <div class="caption"></div>
    <div class="titlecard"><div class="kicker">Alder Street</div><h1 class="title">Last Lawn</h1></div>
    <button class="skip hit" data-a="skip">Skip · Space</button>
  </section>`;

  const $ = s => ui.querySelector(s);
  const $$ = s => [...ui.querySelectorAll(s)];
  const screens = { title: $('#s-title'), levels: $('#s-levels'), hud: $('#s-hud'), pause: $('#s-pause'), result: $('#s-result'), cine: $('#s-cine') };

  ui.addEventListener('click', e => {
    const b = e.target.closest('[data-a],[data-cam],[data-card],[data-lvl]');
    if (!b) return;
    if (b.dataset.cam) return h.cam?.(+b.dataset.cam);
    if (b.dataset.card) return h.card?.(b.dataset.card);
    if (b.dataset.lvl !== undefined) { if (!b.classList.contains('locked')) h.pickLevel?.(+b.dataset.lvl); return; }
    h[b.dataset.a]?.();
  });
  // keep clicks on HUD controls from reaching the canvas
  ui.addEventListener('pointerdown', e => { if (e.target.closest('.hit')) e.stopPropagation(); });

  function show(...names) {
    for (const [k, el] of Object.entries(screens)) el.classList.toggle('on', names.includes(k));
    $('.tags').style.display = names.includes('hud') ? '' : 'none';
  }

  function setProgress(p) {
    $('.levels').innerHTML = LEVELS.map((l, i) => {
      const locked = i >= p.unlocked;
      return `<button class="lvl hit ${locked ? 'locked' : ''}" data-lvl="${i}">
        <div class="n">Evening ${i + 1}</div>
        <div class="name">${l.name}</div>
        <div class="blurb">${locked ? 'Hold the previous evening to unlock.' : l.blurb}</div>
        <div class="meta"><span>$${l.budget}${l.par ? ` · 3★ at $${l.par.three}` : ''}</span><span class="stars">${starStr(p.stars[i] || 0)}</span></div>
      </button>`;
    }).join('');
  }

  let cardEls = [];
  function setLevel(level, index, icons) {
    $('.hud-tl .lv').textContent = `Evening ${index + 1} of ${LEVELS.length}`;
    $('.hud-tl .nm').textContent = level.name;
    $('.budget-label.par').textContent = level.par ? `3★ spend ≤ $${level.par.three} · 2★ ≤ $${level.par.two}` : '';
    $('.cards').innerHTML = level.plants.map((t, i) => {
      const d = PLANTS[t];
      return `<button class="card hit" data-card="${t}">
        <kbd>${CARD_KEYS[i]}</kbd>
        <img src="${icons[t] || ''}" alt="">
        <div class="cn">${d.name}</div><div class="cc">$${d.cost}</div>
        <div class="tip"><b>${d.name} · $${d.cost}</b>${d.desc}<br><span style="color:var(--faint)">Toughness ${d.hp}</span></div>
      </button>`;
    }).join('');
    cardEls = $$('.card');
  }

  let lastBudget = null;
  function update(state, { selected = null } = {}) {
    const bv = $('.bv');
    if (state.budget !== lastBudget) { bv.textContent = Math.floor(state.budget); lastBudget = state.budget; }
    for (const el of cardEls) {
      const t = el.dataset.card;
      el.classList.toggle('sel', t === selected);
      el.classList.toggle('poor', state.budget < PLANTS[t].cost);
    }
    $$('.door').forEach((el, i) => {
      const k = state.doors[i] / 400;
      el.querySelector('.bar i').style.width = `${Math.max(0, k * 100).toFixed(1)}%`;
      el.querySelector('.pc').textContent = `${Math.ceil(k * 100)}%`;
      el.classList.toggle('hurt', k < 0.7 && k >= 0.35);
      el.classList.toggle('crit', k < 0.35);
    });
    const st = $('.st-text');
    const go = $('[data-a="go"]');
    let text = '';
    if (state.phase === 'prep') {
      text = 'Plant before they reach the street.';
      go.hidden = false; go.textContent = 'Start the night';
    } else if (state.phase === 'wave') {
      const left = state.spawnsLeft + state.zombies.filter(z => z.phase !== 'dead').length;
      text = `Wave ${state.waveIndex + 1} of ${state.waveCount} · ${left} still coming`;
      go.hidden = true;
    } else if (state.phase === 'breather') {
      text = `Wave ${state.waveIndex + 1} held · next in ${Math.ceil(state.breatherLeft)}s`;
      go.hidden = false; go.textContent = 'Call next wave';
    } else {
      go.hidden = true;
    }
    if (st.textContent !== text) st.textContent = text;
  }

  // small labels floating above each porch: [{x, y, hp, show}]
  const tagsEl = $('.tags');
  tagsEl.innerHTML = HOUSES.map(n => `<div class="tag"><span>${n}</span><i><b></b></i></div>`).join('');
  const tagEls = [...tagsEl.children];
  function tags(list) {
    list.forEach((t, i) => {
      const el = tagEls[i];
      el.style.opacity = t.show ? '1' : '0';
      el.style.transform = `translate(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px) translate(-50%, -100%)`;
      const b = el.querySelector('b');
      b.style.width = `${Math.max(0, t.hp * 100).toFixed(1)}%`;
      el.classList.toggle('crit', t.hp < 0.35);
    });
  }

  let toastTimer = null;
  function toast(big, sub = '', ms = 2600) {
    const el = $('.toast');
    el.querySelector('.big').textContent = big;
    el.querySelector('.sub').textContent = sub;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), ms);
  }

  function flashBudget() {
    const b = $('.budget');
    b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
  }

  function result({ won, stars, budget, startBudget, par, house, hasNext }) {
    const spent = Math.round(startBudget - budget);
    $('.rk').textContent = won ? 'The street is quiet' : 'The door gave way';
    $('.rt').textContent = won ? 'Alder Street holds' : `${HOUSES[house] ?? 'A house'} has fallen`;
    $('.rs').innerHTML = won ? starStr(stars) : '';
    $('.rl1').textContent = won ? `Spent $${spent} of $${startBudget}` : 'Every door has to hold until the last wave is down.';
    $('.rl2').textContent = won ? (stars < 3 ? (par ? `Spend $${par.three} or less for three stars${stars < 2 ? `, $${par.two} for two` : ''}.` : 'Spend less to earn more stars.') : 'Not a dollar wasted.') : 'Try hedges to buy time, and keep brambles close to the walk.';
    const row = $('.result .row');
    row.innerHTML = won
      ? `${hasNext ? '<button class="primary hit" data-a="next">Next evening</button>' : ''}<button class="hit" data-a="retry">Replay</button><button class="hit" data-a="quit">Evenings</button>`
      : `<button class="primary hit" data-a="retry">Try again</button><button class="hit" data-a="quit">Evenings</button>`;
  }

  function setCam(n) { $$('.cam').forEach(b => b.classList.toggle('on', +b.dataset.cam === n)); }
  function setQuality(q) { $$('[data-q]').forEach(b => { b.textContent = q === 'high' ? 'High' : 'Low'; }); }
  function setSound(on) { $$('[data-s]').forEach(b => { b.textContent = on ? 'On' : 'Off'; }); }

  let capTimer = null;
  function caption(text, ms = 3500) {
    const el = $('.caption');
    if (!text) { el.classList.remove('on'); return; }
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(capTimer);
    capTimer = setTimeout(() => el.classList.remove('on'), ms);
  }
  function titlecard(on) { $('.titlecard').classList.toggle('on', on); }
  function skipVisible(on) { $('.skip').style.display = on ? '' : 'none'; }

  return { show, setProgress, setLevel, update, tags, toast, flashBudget, result, setCam, setQuality, setSound, caption, titlecard, skipVisible, CARD_KEYS };
}
