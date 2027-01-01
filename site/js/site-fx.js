/* oluwainfinite.dev v2 effects (PLAN-V2 J1-J6). The site's only script: self-hosted, loaded as an SRI-pinned
   module under CSP script-src 'self'. No network, no storage, no dependencies. It writes only classes, ARIA
   state and CSS custom properties; every page already works without it (see the CSS bases in the stylesheets).
   Reduced motion: J1/J2/J3/J5 do nothing; J4 and J6 still work, without animation; J7 never autoplays (buttons only). */
const root = document.documentElement;
root.classList.add('js');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const motion = !reduce && matchMedia('(hover: hover) and (pointer: fine)').matches;
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
// Runs step() once per frame for as long as it returns true; kick() (re)starts it.
const loop = (step) => {
  let on = false;
  const frame = () => { on = step(); if (on) requestAnimationFrame(frame); };
  return () => { if (!on) { on = true; requestAnimationFrame(frame); } };
};

/* [J1] Cursor spotlight: the light follows the pointer (CSS base: a fixed glow on hover). */
if (motion) {
  for (const el of $$('[data-spotlight]')) {
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      el.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }
}

/* [J2] Showcase tilt: continuous, glare tracks the pointer, spring ease-back with a slight overshoot (CSS base: 9 poses). */
const tilt = document.querySelector('.tilt');
if (tilt && motion) {
  const MAX_X = 5, MAX_Y = 8, K = 0.09, DAMP = 0.8; // degrees; spring stiffness and damping
  const cur = { rx: 0, ry: 0, gx: 50, gy: 50, g: 0 }, vel = { rx: 0, ry: 0, gx: 0, gy: 0, g: 0 }, goal = { ...cur };
  const kick = loop(() => {
    let moving = false;
    for (const k in cur) {
      vel[k] = (vel[k] + (goal[k] - cur[k]) * K) * DAMP;
      cur[k] += vel[k];
      if (Math.abs(vel[k]) > 0.002 || Math.abs(goal[k] - cur[k]) > 0.01) moving = true;
    }
    const s = tilt.style;
    s.setProperty('--rx', cur.rx.toFixed(3) + 'deg');
    s.setProperty('--ry', cur.ry.toFixed(3) + 'deg');
    s.setProperty('--gx', cur.gx.toFixed(2) + '%');
    s.setProperty('--gy', cur.gy.toFixed(2) + '%');
    s.setProperty('--glare', cur.g.toFixed(3));
    return moving;
  });
  tilt.addEventListener('pointermove', (e) => {
    const r = tilt.getBoundingClientRect(); // the wrapper is never transformed, so this rect is stable
    const px = clamp01((e.clientX - r.left) / r.width), py = clamp01((e.clientY - r.top) / r.height);
    Object.assign(goal, { rx: (0.5 - py) * 2 * MAX_X, ry: (px - 0.5) * 2 * MAX_Y, gx: px * 100, gy: py * 100, g: 1 });
    kick();
  }, { passive: true });
  tilt.addEventListener('pointerleave', () => { Object.assign(goal, { rx: 0, ry: 0, g: 0 }); kick(); });
}

/* [J3] Magnetic primary button: drifts toward the pointer within ~70px of its edge, eases back. */
const mag = document.querySelector('[data-magnetic]');
if (mag && motion) {
  const RADIUS = 70, PULL = 0.3, EASE = 0.18, pos = { x: 0, y: 0 }, goal = { x: 0, y: 0 };
  const kick = loop(() => {
    pos.x += (goal.x - pos.x) * EASE;
    pos.y += (goal.y - pos.y) * EASE;
    mag.style.setProperty('--tx', pos.x.toFixed(2) + 'px');
    mag.style.setProperty('--ty', pos.y.toFixed(2) + 'px');
    return Math.abs(goal.x - pos.x) > 0.05 || Math.abs(goal.y - pos.y) > 0.05;
  });
  addEventListener('pointermove', (e) => {
    const r = mag.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2 - pos.x), dy = e.clientY - (r.top + r.height / 2 - pos.y); // un-magnetised centre
    const near = Math.abs(dx) < r.width / 2 + RADIUS && Math.abs(dy) < r.height / 2 + RADIUS;
    goal.x = near ? dx * PULL : 0;
    goal.y = near ? dy * PULL : 0;
    kick();
  }, { passive: true });
  document.addEventListener('pointerleave', () => { goal.x = goal.y = 0; kick(); });
}

/* [J4] Live filter over the cards already in the DOM (no fetch): multi-chip AND + type-to-search, an aria-live
   "N shown" count, no page jump. [J6] Grid/List toggle; chip filters and the toggle morph with a view transition. */
const index = document.querySelector('.posts-index');
if (index) {
  const chips = $$('.tag-index [data-filter]', index);
  const cards = $$('.tag-section .post-card', index); // every post exactly once (magazine posts appear here as dups)
  const sections = $$('.tag-section', index);
  const search = index.querySelector('#post-search');
  const count = index.querySelector('.filter-count');
  const views = $$('[data-view]', index);
  const sorts = $$('[data-sort]', index);
  const lists = $$('.post-list--grid', index);
  const rank = new Map(cards.map((c, i) => [c, i])); // server order (newest first) breaks every tie
  const by = {
    newest: (a, b) => b.dataset.date - a.dataset.date,
    oldest: (a, b) => a.dataset.date - b.dataset.date,
    title: (a, b) => a.dataset.title.localeCompare(b.dataset.title),
  };
  const active = new Set();
  let query = '';
  let order = 'newest';
  const morph = (fn) => (!reduce && document.startViewTransition ? document.startViewTransition(fn) : fn());
  $$('.post-card', index).forEach((c, i) => { c.style.viewTransitionName = 'pc' + i; });
  index.querySelector('.filter-tools').hidden = false;
  for (const c of chips) c.setAttribute('role', 'button');

  // [J8] Sort: reorders the cards inside each topic row, then the topic panels by their top card. It only moves
  // nodes, so it composes with apply(): hidden state is per card and survives a re-sort. Anything but "newest"
  // drops the "Latest" magazine (CSS .is-resorted) and shows the duplicates so every post is still listed once.
  const resort = () => {
    const cmp = (a, b) => by[order](a, b) || rank.get(a) - rank.get(b);
    for (const l of lists) l.append(...[...l.children].sort(cmp));
    if (sections.length) sections[0].parentNode.append(...[...sections].sort((a, b) => cmp(a.querySelector('.post-card'), b.querySelector('.post-card'))));
    index.classList.toggle('is-resorted', order !== 'newest');
    for (const s of sorts) s.setAttribute('aria-pressed', String(s.dataset.sort === order));
  };

  const apply = () => {
    const filtering = active.size > 0 || query !== '';
    let shown = 0;
    for (const card of cards) {
      const tags = card.dataset.tags.split(' ');
      const ok = [...active].every((t) => tags.includes(t)) && card.dataset.search.includes(query);
      card.hidden = filtering && !ok;
      if (ok) shown++;
    }
    for (const s of sections) s.hidden = filtering && !s.querySelector('.post-card:not([hidden])');
    index.classList.toggle('is-filtering', filtering);
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.filter === 'all' ? active.size === 0 : active.has(c.dataset.filter)));
    count.textContent = shown + ' of ' + cards.length + ' posts shown';
  };

  // Topic chips toggle (All clears); a tag chip on a card selects just that topic and returns to the filter bar.
  index.addEventListener('click', (e) => {
    const a = e.target.closest('a.chip[href^="#"]');
    const chip = a && chips.find((c) => c.getAttribute('href') === a.getAttribute('href'));
    if (!chip) return;
    e.preventDefault(); // no hash change, no jump
    const f = chip.dataset.filter;
    if (a !== chip || f === 'all') { active.clear(); if (f !== 'all') active.add(f); }
    else if (active.has(f)) active.delete(f);
    else active.add(f);
    morph(apply);
    if (a !== chip) index.querySelector('.filter-bar').scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
  });
  index.addEventListener('keydown', (e) => {
    if (e.key === ' ' && e.target.matches('.tag-index [data-filter]')) { e.preventDefault(); e.target.click(); }
  });
  search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); apply(); });
  for (const b of sorts) {
    b.addEventListener('click', () => {
      if (order === b.dataset.sort) return;
      order = b.dataset.sort;
      morph(() => { resort(); apply(); });
    });
  }
  for (const b of views) {
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      morph(() => {
        index.classList.toggle('posts--list', b.dataset.view === 'list');
        for (const v of views) v.setAttribute('aria-pressed', String(v === b));
      });
    });
  }
  // Arriving with #tag-x (for example from a home-page chip) starts with that topic selected.
  const pre = chips.find((c) => c.dataset.filter !== 'all' && c.getAttribute('href') === location.hash);
  if (pre) active.add(pre.dataset.filter);
  apply();
}

/* [J7] Rotators and one shared beat. [data-rot] holds .rot__stage > .rot__item slides (the first carries .is-current in
   the HTML, so without this script slide 1 simply shows). The script adds < > buttons, indicator dots and a Pause
   button, marks hidden slides inert, and advances every rotator on the SAME beat so the page moves together. A rotator
   skips a beat while hovered, focused, paused, offscreen or in a hidden tab. On /posts/ the same beat steps every
   topic row by one card (default view only). Reduced motion: no autoplay and no Pause button; the buttons still work. */
const BEAT = 6000;
const rotators = $$('[data-rot]').map((el) => {
  const items = $$(':scope > .rot__stage > .rot__item', el);
  if (items.length < 2) return null;
  const stage = el.querySelector('.rot__stage');
  const r = { el, items, i: Math.max(0, items.findIndex((x) => x.classList.contains('is-current'))), seen: true, held: false, paused: false };
  const make = (tag, cls, text, label) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text) n.textContent = text;
    if (label) n.setAttribute('aria-label', label);
    if (tag === 'button') n.type = 'button';
    return n;
  };
  const ctl = make('div', 'rot__ctl');
  const prev = make('button', 'rot__btn', '<', 'Previous');
  const next = make('button', 'rot__btn', '>', 'Next');
  const dots = make('span', 'rot__dots');
  dots.setAttribute('aria-hidden', 'true');
  r.dots = items.map(() => dots.appendChild(make('span', 'rot__dot')));
  ctl.append(prev, dots, next);
  r.go = (n) => {
    r.i = (n + items.length) % items.length;
    items.forEach((it, k) => {
      it.classList.toggle('is-current', k === r.i);
      it.inert = k !== r.i;
      r.dots[k].classList.toggle('is-on', k === r.i);
    });
  };
  const live = () => stage.setAttribute('aria-live', reduce || r.paused ? 'polite' : 'off');
  el.setAttribute('role', 'region');
  el.setAttribute('aria-roledescription', 'carousel');
  if (el.dataset.label) el.setAttribute('aria-label', el.dataset.label);
  items.forEach((it, k) => { it.setAttribute('role', 'group'); it.setAttribute('aria-roledescription', 'slide'); it.setAttribute('aria-label', (k + 1) + ' of ' + items.length); });
  prev.addEventListener('click', () => { r.paused = true; live(); r.go(r.i - 1); });
  next.addEventListener('click', () => { r.paused = true; live(); r.go(r.i + 1); });
  if (!reduce) {
    const pause = make('button', 'rot__btn', 'Pause');
    pause.setAttribute('data-rot-pause', '');
    pause.setAttribute('aria-pressed', 'false');
    pause.addEventListener('click', () => {
      r.paused = !r.paused;
      pause.textContent = r.paused ? 'Play' : 'Pause';
      pause.setAttribute('aria-pressed', String(r.paused));
      live();
    });
    ctl.append(pause);
  }
  el.append(ctl);
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') r.held = true; });
  el.addEventListener('pointerleave', () => { r.held = false; });
  el.addEventListener('focusin', () => { r.held = true; });
  el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget)) r.held = false; });
  new IntersectionObserver(([e]) => { r.seen = e.isIntersecting; }).observe(el);
  live();
  r.go(r.i);
  return r;
}).filter(Boolean);

// Topic rows on /posts/: same beat, one card per step, wrap at the end; a touch, wheel or focus holds a row for 12s.
const rows = index ? $$('.tag-section .post-list--grid', index).map((el) => {
  const row = { el, seen: true, hover: false, until: 0 };
  const hold = () => { row.until = Date.now() + 12000; };
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') row.hover = true; });
  el.addEventListener('pointerleave', () => { row.hover = false; });
  for (const t of ['pointerdown', 'wheel', 'focusin']) el.addEventListener(t, hold, { passive: true });
  new IntersectionObserver(([e]) => { row.seen = e.isIntersecting; }).observe(el);
  return row;
}) : [];

if (!reduce && (rotators.length || rows.length)) {
  setInterval(() => {
    if (document.hidden) return;
    for (const r of rotators) if (r.seen && !r.held && !r.paused) r.go(r.i + 1);
    if (!index || index.classList.contains('is-filtering') || index.classList.contains('posts--list')) return;
    for (const row of rows) {
      const el = row.el;
      if (!row.seen || row.hover || Date.now() < row.until || el.scrollWidth <= el.clientWidth + 2) continue;
      // visible cards only: a magazine duplicate sits hidden (display: none) at the head of some rows
      const [a, b] = [...el.children].filter((c) => c.offsetWidth > 0);
      if (!a) continue;
      const step = b ? b.offsetLeft - a.offsetLeft : a.offsetWidth;
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      el.scrollTo({ left: end ? 0 : el.scrollLeft + step, behavior: 'smooth' });
    }
  }, BEAT);
}

/* [J5] Reading progress for the article itself (not the page) plus a "min left" pill from F1's build-time minutes. */
const article = document.querySelector('.post[data-minutes]');
const bar = document.querySelector('.progress');
const pill = document.querySelector('.minleft');
if (article && bar && pill && !reduce) {
  const total = Number(article.dataset.minutes);
  let queued = false;
  const paint = () => {
    queued = false;
    const r = article.getBoundingClientRect(), span = r.height - innerHeight;
    const p = span > 0 ? clamp01(-r.top / span) : 1;
    bar.style.setProperty('--p', p.toFixed(4));
    pill.hidden = p <= 0.02;
    pill.textContent = p > 0.98 ? 'done' : Math.max(1, Math.ceil(total * (1 - p))) + ' min left';
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
  addEventListener('resize', paint, { passive: true });
  paint();
}
