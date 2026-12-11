/* mockup v6.1 — the Work page on the 3D stage, with its HTML on top: label, title, line, «Watch the film» and «See the case study»
   at the bottom left; filters and the counter at the top; arrows by the screen; an invisible button over each hat (keyboard and touch).
   Round I: with no 3D at all (no WebGL, software drawing, «No 3D» in the mockup bar) the plain page (workplain.js) — never the red 2D
   stage; a slow device stays in the room at a lower step (stage3d.js, slowNow). */
import { $, $$, esc, onFrame, isPhone } from './util.js';
import { WORK as PROJECTS, WORK_FILTERS as FILTERS, asset } from './data.js';   // round G: the Work page's items are the four themes
import { createStage3D, softwareGL } from './stage3d.js';
import { createWorkPlain } from './workplain.js';

export function createWorkPage(root, { hat, canvas, reduced, go, no3D, theatreOn = () => false, anfiOn = () => false }) {
  const plain = createWorkPlain(root);     // round I: the page with no 3D (the four themes and their films)
  const k3 = $('.k3', root), c3 = $('.k3-canvas', root);
  $('.k3-top', root).insertAdjacentHTML('afterbegin', '<div class="k-filters" role="group" aria-label="Filter work">' +
    FILTERS.map(([k, l], i) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${i === 0}">${l}</button>`).join('') + '</div>');
  $('.k3-hats', root).innerHTML = PROJECTS.map((p, i) => `<button type="button" class="k3-hat" data-i="${i}" aria-label="Take ${esc(p.title)} out of its hat"></button>`).join('');
  const lbl = $('.k3-lbl', root), title = $('.k3-title', root), count = $('.k3-count', root), text = $('.k3-text', root), topEl = $('.k3-top', root);
  const prevB = $('.k3-prev', root), nextB = $('.k3-next', root), back = $('.k3-back', root);
  const galB = $('.k3-gal', root), portalsEl = $('.k3-portals', root);
  // round E: the landing's hint (how to look, how to come closer), gone at the first move; the waiting sign in the hat's dark after 1 s
  k3.insertAdjacentHTML('beforeend', '<p class="k3-cap" hidden><span class="k3-cap-c"></span><span class="k3-cap-t"></span></p><p class="k3-soon" role="status" hidden>Film — Coming soon</p><p class="k3-hint" hidden></p><p class="k3-wait" role="status" hidden>Loading<span>.</span><span>.</span><span>.</span></p><div class="k3-veil" aria-hidden="true"></div>');
  const capEl = $('.k3-cap', root), capC = $('.k3-cap-c', root), capT = $('.k3-cap-t', root), soonEl = $('.k3-soon', root), hatB = $('.k3-hatb', root);   // round G: the strip's caption, Film's note, «Back to <theme>»
  const hintEl = $('.k3-hint', root), waitEl = $('.k3-wait', root), veilEl = $('.k3-veil', root), hdrEl = $('.s-hdr', root);
  let veilOn = false, veilOp = 0, veilOpW = -1, veilH = -1, verTextH = 96;   // E3 (point 1): the veil at the top, see onFrame
  // its gradient is an image, drawn once here at the veil's own size (16 × 200 px; a 1 px-wide one was drawn as a flat band, no fade): a CSS
  // gradient's first draw over the canvas cost a 115–127 ms frame on a browser's first entry, and drawn early in the hat's dark instead it
  // made the cold entry ~130 ms longer; an image costs neither
  { const cv = document.createElement('canvas'); cv.width = 16; cv.height = 200; const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 200);
    gr.addColorStop(0, 'rgba(12, 12, 16, .66)'); gr.addColorStop(0.7, 'rgba(12, 12, 16, .66)');   /* round H: .58 → .66 — the screen now shows the film's true white */ gr.addColorStop(1, 'rgba(12, 12, 16, 0)'); g.fillStyle = gr; g.fillRect(0, 0, 16, 200);
    veilEl.style.backgroundImage = `url(${cv.toDataURL()})`; veilEl.style.backgroundSize = '100% 100%'; }
  portalsEl.innerHTML = PROJECTS.map((p, i) => `<button type="button" class="k3-portal" data-k="${i}">${esc(p.title)}</button>`).join('');
  const anState = () => s3 && s3.anfi.mode ? s3.anfi.state : null;
  let s3 = null, mode = 'none', active = false, filter = 'all', seen = false, slowNote = '';

  function onShown(p, i, n) {
    // round G: the theme and the client over the chosen video's title
    lbl.textContent = p.theme ? `${p.theme.title} · ${p.cat}` : p.cat; title.textContent = p.name || p.title;   /* round I: no placeholder line */
    count.textContent = `${i + 1} / ${n}`;
    text.classList.remove('in'); void text.offsetWidth; text.classList.add('in');
    prevB.disabled = i <= 0; nextB.disabled = i >= n - 1;
    $('.c-name', root).textContent = p.name || p.title; $('.c-cat', root).textContent = p.cat;
    $$('.c-ba img', root).forEach(im => { if (im.getAttribute('src') !== asset(p.poster)) im.src = asset(p.poster); });
    $$('.k3-hat', root).forEach(b => b.setAttribute('aria-current', String(PROJECTS[+b.dataset.i] === p)));
  }
  function ensure3D() {
    if (no3D()) return null;               // «No 3D» wins even when the 3D stage already exists
    if (s3) return s3;
    if (softwareGL()) { slowNote = 'This device has no graphics acceleration, so the 3D room is off.'; return null; }   // round F (Task 9): before the hat
    s3 = createStage3D(c3, { projects: PROJECTS, reduced, onShown, theatreOn, anfiOn });
    if (s3) s3.onSlow(() => { slowNote = 'The 3D stage ran too slowly here, so the 3D room is off.'; usePlain(); });   // round I: the mockup's comparison stages only — the amphitheatre steps down instead
    return s3;
  }
  function usePlain() {
    mode = 'plain'; k3.hidden = true; if (s3) s3.leave(); document.documentElement.classList.remove('stage-lock');
    plain.enter(no3D() ? 'Mockup: «No 3D» is on — this is the page without the 3D room.' : slowNote);
    window.__mock.workMode = 'plain';
  }
  function use3D(project, gate) {
    mode = '3d'; k3.hidden = false; plain.leave();
    // round F2: with the hat over the page one came from, the page is left exactly as it is till the mouth — its scroll, and its scrollbar
    // (the final review: locking it here took a classic scrollbar away and shifted the page sideways); the app locks and scrolls at the mouth
    back.hidden = true; if (!document.documentElement.classList.contains('anfi-over')) { document.documentElement.classList.add('stage-lock'); scrollTo(0, 0); }
    filter = 'all'; $$('.k3 .k-filters button', root).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.f === 'all')));
    s3.filterNow && s3.filterNow(PROJECTS);
    s3.enter(project >= 0 ? project : 0, { gate, carried: project >= 0 });   // round E: a work brought by the page comes out of a hat on landing
    window.__mock.workMode = '3d';
  }

  // the gallery (C2): «View the gallery», «Back to my seat», a portal chosen by its name, by a click on it, or with Enter
  galB.addEventListener('click', () => s3 && s3.gallery());
  hatB.addEventListener('click', () => s3 && s3.backToTheme());   // round I: the hat — the theme's strip again, the film on the screen at its centre   // round G: the theme's strip again, at the frame chosen   // round E: «Look around» — from «ver» back to the 360°
  portalsEl.addEventListener('focusin', e => { const b = e.target.closest('.k3-portal'); if (b && s3 && anState() === 'galeria') s3.turnToPortal(+b.dataset.k); });
  // final review: a mouse's click (detail ≥ 1) right after a drag in the 360° never chooses, wherever the browser sends it; the keyboard's does
  const afterDrag = e => e.detail && s3 && s3.dragged && s3.anfi.state === 'galeria';
  portalsEl.addEventListener('click', e => { const b = e.target.closest('.k3-portal'); if (b && s3 && !afterDrag(e)) s3.choosePortal(+b.dataset.k); });
  prevB.addEventListener('click', () => s3 && s3.step(-1));
  nextB.addEventListener('click', () => s3 && s3.step(1));
  $('.k3-hats', root).addEventListener('click', e => { const b = e.target.closest('.k3-hat'); if (b && s3 && !afterDrag(e)) s3.pick(+b.dataset.i); });
  // round E: in the 360° a hat (the next work comes out of it), a portal, or the screen (straight to «ver»); in «ver» a hat
  c3.addEventListener('click', e => { if (!s3) return; const st = anState(), x = e.clientX, y = e.clientY;
    if (st === 'galeria') { if (s3.dragged) return; const h = s3.pickAt(x, y); if (h >= 0) { s3.pick(h); return; } const k = s3.portalAt(x, y); if (k >= 0) { s3.choosePortal(k); return; } if (s3.screenAt(x, y)) s3.toView(); return; }
    if (st && st !== 'lugar' && st !== 'ver') return; const i = s3.pickAt(x, y); if (i >= 0) { s3.pick(i); return; }
    // round F (Task 8): in «ver», a click (not a swipe) outside the screen and the hats goes back to the 360° — not with the case study open
    // round I: a click on the screen itself is the film's, as on YouTube — a mouse pauses or plays; a finger only shows the bar (the player)
    if (st === 'ver' && down && Math.hypot(x - down[0], y - down[1]) <= 6 && s3.screenAt(x, y)) { if (downType === 'mouse') s3.player.toggle(); return; }
    if (st === 'ver' && down && Math.hypot(x - down[0], y - down[1]) <= 6 && document.documentElement.classList.contains('stage-lock') && !s3.screenAt(x, y)) s3.lookAround(); });
  let down = null, downType = 'mouse'; c3.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; downType = e.pointerType || 'mouse'; });
  $('.k3 .k-filters', root).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !s3 || b.dataset.f === filter) return;
    filter = b.dataset.f; $$('.k3 .k-filters button', root).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    // round G: a theme's chip takes the camera to that theme's wall (from «ver», by the 360° first); «All» leaves the camera where it is
    const k = PROJECTS.findIndex(p => p.key === filter); if (k < 0) return; const st = anState();
    if (st === 'galeria') s3.turnToPortal(k); else if (st === 'ver') { s3.lookAround(); setTimeout(() => { if (anState() === 'galeria') s3.turnToPortal(k); }, 1100); }
  });
  document.addEventListener('watchclosed', e => { if (s3 && active && mode === '3d') s3.player.resumeAt(e.detail.t, e.detail); });
  back.addEventListener('click', () => { scrollTo({ top: 0, behavior: reduced() ? 'auto' : 'smooth' }); back.hidden = true; document.documentElement.classList.add('stage-lock'); s3 && s3.caseStudy(false); });
  // round F (Task 7): the cursor's place for the edge turn — a mouse or touchpad only (a finger or a pen sends none), and none out of the window
  const edge = (x, y, t, buttons = 0) => { if (s3 && s3.edgeAt) s3.edgeAt(x, y, t, buttons); };   // round F2: the oval needs the height too
  addEventListener('pointermove', e => edge(e.pointerType === 'mouse' ? e.clientX : null, e.clientY, e.target, e.buttons), { passive: true });   // final review: a button held is a drag, not the edge
  addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') edge(null); }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => edge(null)); addEventListener('blur', () => edge(null));
  // round H: any gesture in Work arms the big screen's sound (player.unlock runs inside it, as Safari asks)
  const arm = () => { if (active && mode === '3d' && s3) s3.player.unlock(); };
  root.addEventListener('pointerdown', arm, true); root.addEventListener('click', arm, true); addEventListener('keydown', arm, true);
  addEventListener('keydown', e => {
    if (e.defaultPrevented) return;   /* final review: an Esc that closed «Watch the film» does not also leave «ver» */
    if (!active || mode !== '3d' || document.getElementById('lightbox').hidden === false || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (anState() === 'fita') { const k = e.key;   // round G: the strip — ← → (↑ ↓) a frame, Enter the centre's, Esc out
      if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); s3.stripStep(1); } else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); s3.stripStep(-1); }
      else if (k === 'Enter') { e.preventDefault(); s3.stripChoose(); } else if (k === 'Escape') { e.preventDefault(); s3.stripClose(); } return; }
    if (e.key === 'Escape' && s3.player && (s3.player.exitFullscreen() || s3.player.fsJustEnded)) { e.preventDefault(); return; }   // round I: Esc in full screen leaves full screen only
    if (anState() === 'ver' && back.hidden && !e.ctrlKey && !e.metaKey && !e.altKey) {   /* final review: with the case study open the keys scroll the page */   // round H: in «ver» the keys are the film's, as on YouTube
      const P = s3.player, k = e.key, onBtn = !!e.target.closest('button, a, [role=slider]'), d = P.state.duracao;
      const act = k === 'PageDown' ? () => s3.step(1) : k === 'PageUp' ? () => s3.step(-1) : k === 'ArrowRight' ? () => P.skip(5) : k === 'ArrowLeft' ? () => P.skip(-5)
        : k === 'l' || k === 'L' ? () => P.skip(10) : k === 'j' || k === 'J' ? () => P.skip(-10) : k === 'm' || k === 'M' ? () => P.mute()
        : k === 'f' || k === 'F' ? () => P.fullscreen()   /* round I: as on YouTube */
        : (k === 'k' || k === 'K' || (k === ' ' && !onBtn)) ? () => P.toggle() : /^[0-9]$/.test(k) ? () => { if (d > 0) P.seek(d * +k / 10); } : null;
      if (act) { e.preventDefault(); act(); P.wake(); return; } }
    if (e.key === 'ArrowRight') { e.preventDefault(); s3.step(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); s3.step(-1); }
    const st = anState();
    if (st === 'galeria' && e.key === 'Enter' && !e.target.closest('button, a')) { e.preventDefault(); const k = s3.focusedPortal(); if (k >= 0) s3.choosePortal(k); else s3.toView(); }   // round E: no portal in focus: straight to «ver»
    if (st === 'ver' && e.key === 'Escape') { e.preventDefault(); if (!back.hidden) back.click(); else s3.lookAround(); }   // round E: Esc in «ver» looks around (the seat is gone); E2 (minor 11): the case study open, Esc closes it first
  });
  let sx = null;
  c3.addEventListener('pointerdown', e => { sx = e.clientX; });
  c3.addEventListener('pointerup', e => { if (sx == null) return; const dx = e.clientX - sx; sx = null; const st = anState(); if (st && st !== 'lugar' && st !== 'ver') return;   /* in the gallery a drag turns, never swaps; in «ver» it swaps */ if (Math.abs(dx) > 40 && s3) s3.step(dx < 0 ? 1 : -1); });
  c3.style.touchAction = 'pan-y';

  // the HTML that follows the 3D: arrows beside the screen, a button over each hat
  onFrame(dt => {
    if (!active || mode !== '3d' || !s3) return;
    hat.pose({ x: 0.5, y: 0.5, h: 0.1, visible: false });       // the page's own hat stays out of the 3D stage
    const st = anState(), gal = st === 'galeria' || st === 'ida' || st === 'escolha' || st === 'volta';
    k3.classList.toggle('anfi', !!st); k3.classList.toggle('gallery', gal); k3.classList.toggle('opening', st === 'entrada'); k3.classList.toggle('fita', st === 'fita');   /* round E: no text or controls over the hat, the dive and the descent */ c3.style.touchAction = gal || st === 'fita' ? 'none' : 'pan-y';
    // round E: no «View the gallery» (the page opens in the 360°); «Look around» in «ver», not over the case study
    // E3 (the creative chat's point 2b): on a phone no portal names until the first move — the film, its category and title, the hint
    { const ct = s3.current && s3.current.theme, okB = st === 'ver' && back.hidden && !!ct && ct.videos.length > 0; hatB.hidden = !okB;   // round I: «Back to <theme>» is the hat icon
      if (okB && hatB.dataset.k !== ct.key) { hatB.dataset.k = ct.key; const n = `Choose another ${ct.title} film`; hatB.setAttribute('aria-label', n); hatB.title = n; }
      const S = st === 'fita' ? s3.anfiStrip : null, it = S && S.open ? PROJECTS.find(p => p.key === S.theme) : null, v = it && S.phase === 'aberta' ? it.theme.videos[S.centre] : null;   // the centre frame's client and title, under it
      capEl.hidden = !v; if (v) { if (capEl.dataset.v !== v.id) { capEl.dataset.v = v.id; capC.textContent = v.client; capT.textContent = v.title; } capEl.style.top = Math.round(Math.min(innerHeight - 90, S.capY)) + 'px'; }
      soonEl.hidden = !(s3.anfiSoon && performance.now() - s3.anfiSoon < 2600); }
    galB.hidden = true; portalsEl.hidden = st !== 'galeria' || (isPhone() && s3.anfiHint);
    // each portal's name: under its portal while it is in view; otherwise held at the edge on its side (← LING), so every portal can be
    // reached by Tab, by touch or by a click at any moment — focusing one turns the camera to it
    // E2 (the 100 % proofs): the names held at the edges start under the title line when it shows (on a phone they came up against it)
    const lineOn = text.classList.contains('show'), lineBox = lineOn ? text.getBoundingClientRect() : null, edgeTop = Math.max(innerHeight * 0.62, lineBox ? lineBox.bottom + 30 : 0);
    // E3 (point 2a): the work on the screen is never a name held at the edge — its title is already under the screen
    if (st === 'galeria') { const edgeY = { l: 0, r: 0 }, curT = s3.current && s3.current.title; s3.portalPoints().forEach((q, k) => { const b = portalsEl.children[k], t = PROJECTS[k % PROJECTS.length].title;
      b.classList.toggle('focus', q.focus); b.hidden = q.inList === false || (!q.on && q.alto); if (b.hidden) return;   // the final review: a portal filtered out has no name; round F: nor one out of the frame along (looking up or down)
      // the work on the screen held at the edge: not seen, no place in the column, still reached by Tab (E's criterion 6) — focused, it shows
      const quiet = !q.on && t === curT && document.activeElement !== b; b.classList.toggle('cur', quiet);
      if (q.on) { b.classList.remove('edge', 'left', 'right'); if (b.dataset.lbl !== 'c') { b.dataset.lbl = 'c'; b.textContent = t; } b.style.left = q.x + 'px'; b.style.top = Math.min(innerHeight - 90, q.bottom + 32) + 'px'; }   /* under the portal's own edge, however close the lens */
      else { const side = q.side < 0 ? 'l' : 'r'; b.classList.add('edge'); b.classList.toggle('left', side === 'l'); b.classList.toggle('right', side === 'r'); if (b.dataset.lbl !== side) { b.dataset.lbl = side; b.innerHTML = side === 'l' ? '<span aria-hidden="true">← </span>' + esc(t) : esc(t) + '<span aria-hidden="true"> →</span>'; }
        b.style.left = (side === 'l' ? 12 : innerWidth - 12) + 'px'; b.style.top = (edgeTop + edgeY[side] * 52) + 'px'; if (!quiet) edgeY[side]++; } }); }
    const r = s3.screenRect(), ph = isPhone(), midY = gal ? innerHeight / 2 : (r.top + r.bottom) / 2;
    s3.player.sync(st === 'ver' && !(s3.current && s3.current.soon), r);   // round H: the bar under the screen in «ver» (round I: not for «Coming soon», nothing to play)
    // round I: the screen starts under the categories' row (not only the header) — nothing on the film
    if (st === 'ver' || st === 'lugar') verTextH = text.offsetHeight || verTextH; s3.setVerRoom(Math.max(hdrEl.getBoundingClientRect().bottom, topEl.getBoundingClientRect().bottom) + 12, 58 + verTextH + 16);
    k3.classList.toggle('ver', st === 'ver'); k3.classList.toggle('ph', ph);   /* final review: every frame, so the first «ver» lands on it */
    if (st === 'ver' && ph) text.style.setProperty('--k3-below', Math.round(r.bottom + 58) + 'px');   /* round I: on a phone the title in the row of the arrows and the hat, under the bar */
    if ((st === 'lugar' || st === 'ver') && !ph) {   // C2b: the text starts 10 px under the screen; C2c: its left edge on the screen's (round E: in «ver» too — never on the film); round H: in «ver» under the bar
      text.style.setProperty('--k3-below', Math.round(r.bottom + (st === 'ver' ? 58 : 10)) + 'px'); text.style.setProperty('--k3-left', Math.round(r.left) + 'px'); }
    // E2 (the creative chat's point 4): in the 360°, while the screen is in the frame (≥ 60 % of it in the window, room under it), the work's
    // category and title under it — no buttons, never on the film; gone as the screen leaves the frame
    // the final review of E2: compact on the whole 360° side (going, choosing, coming back too) — out of it the full block (its line and
    // buttons) showed while it faded, and its buttons took clicks in the flight; shown with hysteresis (on at ≥ 60 % of the screen, off under
    // 55 %; its bottom 24 px clear to come on, 16 px to stay), measured with its real height — no flicker at the gate
    const was = text.classList.contains('show'), lh = text.offsetHeight || 48, vis = st === 'galeria' ? s3.screenVisible() : 0;
    const showLine = st === 'galeria' && vis >= (was ? 0.55 : 0.6) && r.bottom + 10 + lh <= innerHeight - (was ? 16 : 24);
    text.classList.toggle('compact', gal); text.classList.toggle('show', showLine);
    if (showLine) { text.style.setProperty('--k3-below', Math.round(r.bottom + 10) + 'px'); text.style.setProperty('--k3-left', Math.round(Math.max(16, r.left)) + 'px'); }
    // E3 (the creative chat's point 1): in the 360° the menu never depends on the film — the filters and the counter on solid pills (CSS,
    // .in360), and while the screen is behind the header a veil of the stage's colour at the top, never past the visible film's top quarter;
    // on and off with hysteresis (on with the screen behind ≥ 6 % of the header's band, off under 2 %), its opacity stepped ≤ 0.08 a frame
    // (~200 ms; at once in reduced motion); its height is a scale of a fixed gradient (no repaint)
    const in360 = st === 'galeria' || st === 'fita'; k3.classList.toggle('in360', in360);   // round G: over the strip too
    let vh = -1, hb = 0;
    if (st === 'fita') { hb = hdrEl.getBoundingClientRect().bottom; veilOn = true; vh = hb + 24; }   // round G: the strip runs under the menu — the veil always
    else if (in360) { hb = hdrEl.getBoundingClientRect().bottom; const f = s3.screenBehind(0, hb);
      veilOn = veilOn ? f >= 0.02 : f >= 0.06;
      const sp = s3.screenSpan(); if (sp) vh = Math.max(0, Math.min(hb + 24, sp.top + (sp.bottom - sp.top) * 0.25)); } else veilOn = false;   // no span (a point behind the camera): the height holds
    const stp = reduced() ? 1 : Math.min(0.08, dt * 5); veilOp += Math.max(-stp, Math.min(stp, (veilOn ? 1 : 0) - veilOp));
    if (veilOn && vh >= 0 && Math.abs(vh - veilH) > 0.5) { veilH = vh; veilEl.style.transform = `scaleY(${(vh / 200).toFixed(4)})`; }
    if (veilOp !== veilOpW) { veilOpW = veilOp; veilEl.style.opacity = veilOp.toFixed(3); }
    veilEl.classList.toggle('on', veilOn);
    // the final review (I1): looking down, the film's top quarter falls short of the menu — then the menu takes the pills too (the plan's own
    // branch): on while the veil's solid part (its top 70 %) ends above the header's foot, off once it reaches 8 px past it
    const solid = veilOn && veilH > 0 ? veilH * 0.7 : 0, short = veilOn && (hdrEl.classList.contains('veil-short') ? solid < hb + 8 : solid < hb - 8);
    hdrEl.classList.toggle('veil-short', short);
    if (gal) { prevB.disabled = nextB.disabled = false; prevB.setAttribute('aria-label', 'Turn left'); nextB.setAttribute('aria-label', 'Turn right'); prevB.style.cssText = `left:12px;top:${midY - 22}px`; nextB.style.cssText = `left:${innerWidth - 56}px;top:${midY - 22}px`; }
    else { prevB.setAttribute('aria-label', 'Previous work'); nextB.setAttribute('aria-label', 'Next work'); prevB.disabled = s3.index <= 0; nextB.disabled = s3.index >= s3.list.length - 1; }
    // round I: on a phone the arrows and the hat in the title's row, at its right — never on the film; on a computer beside the screen, the
    // hat under the → arrow, its foot on the screen's
    const rowY = r.bottom + 58;
    if (gal) {} else if (ph) { const R = innerWidth - 16; hatB.style.cssText = `left:${R - 44}px;top:${rowY}px`; nextB.style.cssText = `left:${R - 88}px;right:auto;top:${rowY + 4}px`; prevB.style.cssText = `left:${R - 132}px;right:auto;top:${rowY + 4}px`; }   /* the final review: 36 px arrows (44 to touch) */
    else { prevB.style.cssText = `left:${Math.max(8, r.left - 56)}px;top:${midY - 22}px`; nextB.style.cssText = `left:${Math.min(innerWidth - 52, r.right + 12)}px;top:${midY - 22}px`; hatB.style.cssText = `left:${Math.min(innerWidth - 52, r.right + 12)}px;top:${r.bottom - 44}px`; }
    for (const b of $$('.k3-hat', root)) {
      const h = s3.hats[+b.dataset.i], q = s3.project(h.position.clone().setY(h.position.y + 0.22)), sz = Math.max(44, Math.abs(s3.project(h.position.clone().setX(h.position.x + 0.33)).x - q.x) * 2);
      // round E: in the 360° too (a hat clicked: the next work comes out of it) — only a hat in front of the camera and inside the window
      const front = h.position.clone().sub(s3.camera.position).dot(s3.camera.getWorldDirection(h.position.clone())) > 0, inView = front && q.x > 0 && q.x < innerWidth && q.y > 0 && q.y < innerHeight;
      if (st && b.dataset.lbl !== 'e') { b.dataset.lbl = 'e'; b.setAttribute('aria-label', 'Take the next work out of this hat'); }   // round E: a hat is no work's in the amphitheatre
      b.hidden = !h.visible || (gal && st !== 'galeria') || st === 'entrada' || st === 'fita' || (!!st && !inView) || (st === 'ver' && ph);   /* the final review: on a phone in «ver» the title's row lies over the stage's hats — a tap there is the row's, not a hat's */ b.style.cssText = `left:${q.x - sz / 2}px;top:${q.y - sz / 2}px;width:${sz}px;height:${sz}px`;
    }
    // round E: the hint after landing (until the first move), the waiting sign after 1 s of the hat's dark
    const ht = isPhone() ? 'Swipe to look around · tap the screen to get closer' : 'Drag to look around · click the screen to get closer';
    if (hintEl.textContent !== ht) hintEl.textContent = ht; hintEl.hidden = !s3.anfiHint; waitEl.hidden = !(s3.anfiWait != null ? s3.anfiWait : s3.anfiDarkFor > 1000);   // round F: the hat waiting 3 s for the room, or its dark for 1 s
    window.__mock.work3d = { index: s3.index, busy: s3.busy(), case: +s3.caseK.toFixed(2), title: s3.current && s3.current.title, state: st };
  });

  return {
    get stage() { return mode === '3d' ? { get target() { return s3.index; } } : { target: 0 }; },
    get s3() { return s3; }, get mode() { return mode; },
    get intro() { return mode === '3d' && !!s3 && !!s3.anfiIntro; },   // round E: the hat is on — the page lifts its veil on it at once
    ready() { return mode === '3d' && s3 && s3.ready ? s3.ready() : Promise.resolve(); },
    // round F2: the next entry into the amphitheatre comes in by the hat (the visit's first, with motion, in 3D) — then it comes in over the page
    hatNext() { return anfiOn() && !no3D() && !reduced() && !softwareGL() && (!s3 || !s3.anfiSeen); },
    enter(project, gate) {
      active = true;
      if (ensure3D()) use3D(project, gate); else { if (!no3D() && !s3) slowNote = slowNote || 'This browser has no WebGL, so the 3D room is off.'; usePlain(); }
    },
    leave() { active = false; if (s3) s3.leave(); plain.leave(); document.documentElement.classList.remove('stage-lock'); },
    resetVisit() { seen = false; if (s3) s3.resetVisit(); }
  };
}
