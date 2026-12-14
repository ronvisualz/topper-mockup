/* mockup v6, round H (H-DESIGN «2 e 3 · O ecrã grande passa a ser o leitor») — the big screen as the player: the film with sound in «ver»,
   a thin bar under the screen (play/pause, the time, a timeline to click or drag, the sound) and YouTube's keys. It drives the big screen's
   own video element (stage3d.js); the room tells it, each frame, whether it is in «ver» and where the screen's lower edge is.
   Sound needs a gesture: any pointer or key in Work arms it (unlock: inside the gesture, as Safari asks, the element is played — never
   started), and the sound comes on as «ver» is reached; a page that opens straight into «ver» stays silent, its sound button ready.
   Leaving «ver» the sound goes down in 300 ms and the film plays on, silent, in the room. */
const VOL_KEY = 'topper.volume', FADE_MS = 300, IDLE_MS = 2500;
const fmt = t => { if (!isFinite(t) || t < 0) t = 0; const s = Math.floor(t % 60), m = Math.floor(t / 60) % 60, h = Math.floor(t / 3600); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
const readVol = () => { try { const v = parseFloat(sessionStorage.getItem(VOL_KEY)); return isFinite(v) ? Math.max(0, Math.min(1, v)) : 1; } catch (e) { return 1; } };
const saveVol = v => { try { sessionStorage.setItem(VOL_KEY, String(v)); } catch (e) {} };

export function createPlayer({ video, root, fallback = null }) {   // round I: fallback — the page's player, where no full screen exists
  const bar = root.querySelector('.k3-player'), q = s => bar.querySelector(s);
  const playB = q('.kp-play'), muteB = q('.kp-mute'), fsB = q('.kp-fs'), track = q('.kp-track'), fill = q('.kp-fill'), buf = q('.kp-buf'), knob = q('.kp-knob'), tNow = q('.kp-time'), tDur = q('.kp-dur');
  let armed = false, inVer = false, volume = readVol(), wantSound = true, fadeT = null, lastMove = 0, dragging = false, shown = false;
  const hasGesture = () => armed;   // a gesture in Work this visit (a page opened straight into «ver» has none)
  function fadeTo(v, then) {
    cancelAnimationFrame(fadeT); const v0 = video.volume, t0 = performance.now();
    const step = () => { const k = Math.min(1, (performance.now() - t0) / FADE_MS); try { video.volume = v0 + (v - v0) * k; } catch (e) {} if (k < 1) fadeT = requestAnimationFrame(step); else if (then) then(); };
    fadeT = requestAnimationFrame(step);
  }
  function soundOn() {   // in «ver», after a gesture: unmuted, the volume up from 0
    if (!hasGesture() || !wantSound) return false;
    try { video.volume = 0; } catch (e) {} video.muted = false;
    const pr = video.paused ? null : video.play(); if (pr && pr.catch) pr.catch(() => { video.muted = true; render(); });
    fadeTo(volume); return true;
  }
  function soundOff() { if (video.muted) return; fadeTo(0, () => { video.muted = true; try { video.volume = volume; } catch (e) {} render(); }); }
  function render() {
    const d = video.duration, t = video.currentTime, ok = isFinite(d) && d > 0;
    const pct = ok ? Math.min(1, t / d) : 0; fill.style.transform = `scaleX(${pct})`; knob.style.left = (pct * 100) + '%';
    let b = 0; try { for (let i = 0; i < video.buffered.length; i++) if (video.buffered.start(i) <= t + 0.5) b = Math.max(b, video.buffered.end(i)); } catch (e) {}
    buf.style.transform = `scaleX(${ok ? Math.min(1, b / d) : 0})`;
    tNow.textContent = fmt(t); tDur.textContent = ok ? fmt(d) : '–:––';
    track.setAttribute('aria-valuenow', String(Math.round(t))); track.setAttribute('aria-valuemax', String(ok ? Math.round(d) : 0)); track.setAttribute('aria-valuetext', fmt(t) + (ok ? ' of ' + fmt(d) : ''));
    playB.classList.toggle('paused', video.paused); playB.setAttribute('aria-label', video.paused ? 'Play' : 'Pause');
    const silent = video.muted || video.volume === 0; muteB.classList.toggle('muted', silent); muteB.setAttribute('aria-label', silent ? 'Sound on' : 'Mute');
    if (fsB) fsB.disabled = !ok;   // round I: no full screen before the film knows its length
  }
  /* round I (I-DESIGN 5): full screen as on YouTube — the big screen's own element (already playing, its data in: no second copy, nothing
     to hand over, a first tap on an iPhone does not fail), with the device's own controls while it lasts; where a browser has none, the
     page's player (fallback) from the same time */
  let fsExitAt = 0, fsWasPlaying = false;   // the final review: iOS pauses its video as its own player closes — it plays on in «ver»
  const fsNow = () => document.fullscreenElement === video || document.webkitFullscreenElement === video || !!video.webkitDisplayingFullscreen;
  async function fullscreen() {
    armed = true; wake(); if (!(video.duration > 0) || fsNow()) return null; fsWasPlaying = !video.paused;
    const req = video.requestFullscreen || video.webkitRequestFullscreen;
    if (req) { video.controls = true; try { await req.call(video); return 'nativo'; } catch (e) { video.controls = false; } }
    if (video.webkitEnterFullscreen) { try { video.webkitEnterFullscreen(); return 'ios'; } catch (e) {} }
    if (fallback) { fallback(); return 'leitor'; } return null;
  }
  function fsEnded() { if (fsNow()) return; if (video.controls) video.controls = false; fsExitAt = performance.now();
    if (fsWasPlaying && video.paused && inVer) { const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); } fsWasPlaying = false; wake(); render(); }
  document.addEventListener('fullscreenchange', fsEnded); document.addEventListener('webkitfullscreenchange', fsEnded); video.addEventListener('webkitendfullscreen', fsEnded);
  function exitFullscreen() { if (!fsNow()) return false; const x = document.exitFullscreen || document.webkitExitFullscreen; if (x) { const pr = x.call(document); if (pr && pr.catch) pr.catch(() => {}); } else if (video.webkitExitFullscreen) video.webkitExitFullscreen(); return true; }
  function seek(t) { const d = video.duration; if (!isFinite(d) || !(d > 0)) return false; video.currentTime = Math.max(0, Math.min(d - 0.05, t)); wake(); render(); return true; }   // before the film knows its length: nothing moves
  function skip(dt) { return seek(video.currentTime + dt); }
  function toggle() { if (video.paused) { const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); } else video.pause(); wake(); render(); }
  function mute(on = !(video.muted || video.volume === 0)) {
    armed = true; wantSound = !on;
    if (on) { video.muted = true; } else { video.muted = false; if (video.volume === 0) video.volume = volume || 1; volume = video.volume; saveVol(volume); }
    wake(); render();
  }
  function wake() { lastMove = performance.now(); }
  const atX = x => { const r = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / Math.max(1, r.width))); };
  track.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); armed = true; dragging = true; track.setPointerCapture(e.pointerId); seek(atX(e.clientX) * video.duration); });
  track.addEventListener('pointermove', e => { if (dragging) seek(atX(e.clientX) * video.duration); });
  const endDrag = () => { dragging = false; }; track.addEventListener('pointerup', endDrag); track.addEventListener('pointercancel', endDrag);
  track.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); skip(5); } else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); skip(-5); } });
  playB.addEventListener('click', e => { e.stopPropagation(); armed = true; toggle(); });
  muteB.addEventListener('click', e => { e.stopPropagation(); mute(); });
  if (fsB) fsB.addEventListener('click', e => { e.stopPropagation(); fullscreen(); });
  bar.addEventListener('pointerdown', e => e.stopPropagation());   // the bar is not the room: no drag, no click outside
  for (const ev of ['timeupdate', 'durationchange', 'progress', 'play', 'pause', 'volumechange', 'loadedmetadata']) video.addEventListener(ev, render);
  // any gesture in Work arms the sound; inside it, the element is played (WebKit lets an element played in a gesture play with sound later)
  let unlocks = 0, unlockTok = 0;   // round K: keepPlaying() cancels an unlock's pending pause (the projector switched on in the same click)
  function unlock() { armed = true; if (!video.currentSrc && !video.getAttribute('src')) return;
    if (!video.paused) { const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); return; }
    if (inVer) return;   /* paused in «ver»: the gesture's own handler plays or pauses (a play here let Space's toggle pause it again) */
    // final review: paused (the strip open, a wall's film on): played in the gesture all the same, then paused again — unless «ver» has come meanwhile
    unlocks++; const src = video.currentSrc, tok = ++unlockTok, back = () => { if (tok === unlockTok && !inVer && video.currentSrc === src) video.pause(); }; const pr = video.play(); if (pr && pr.then) pr.then(back, () => {}); else back(); }
  addEventListener('pointermove', e => { if (inVer && e.pointerType === 'mouse') wake(); }, { passive: true });
  addEventListener('pointerdown', e => { if (inVer && e.pointerType !== 'mouse') wake(); }, { passive: true, capture: true });   /* final review: a tap shows the bar */
  /* each frame: in «ver» or not, and the screen's lower edge in CSS px { left, right, bottom } */
  function sync(ver, rect) {
    if (ver && !inVer) { inVer = true; wake(); soundOn(); }
    else if (!ver && inVer) { inVer = false; soundOff(); }
    const show = inVer && !!rect && (dragging || performance.now() - lastMove < IDLE_MS || video.paused || (video.muted && !armed) || document.activeElement && bar.contains(document.activeElement));   // silent for want of a gesture: the bar stays, its sound button the way in
    if (show !== shown) { shown = show; bar.classList.toggle('on', show); }
    bar.hidden = !inVer;
    if (inVer && rect) { bar.style.left = Math.round(rect.left) + 'px'; bar.style.width = Math.round(rect.right - rect.left) + 'px'; bar.style.top = Math.round(rect.bottom + 8) + 'px'; }
  }
  /* «Watch the film»: the big screen paused, the player starts where it was; back from it, the big screen goes on from the player's time */
  function handOff() { const t = video.currentTime; video.pause(); return t; }
  function resumeAt(t, { volume: v = volume, muted = false } = {}) {
    if (isFinite(t)) seek(t); volume = Math.max(0, Math.min(1, v)); saveVol(volume);
    if (inVer && !muted) { armed = true; wantSound = true; video.muted = false; try { video.volume = volume; } catch (e) {} }
    const pr = video.play(); if (pr && pr.catch) pr.catch(() => {}); render();
  }
  const show = rect => sync(true, rect), hide = () => sync(false, null);
  return {
    unlock, keepPlaying() { unlockTok++; }, sync, show, hide, seek, skip, toggle, mute, handOff, resumeAt, wake, bar, fullscreen, exitFullscreen,
    isFullscreen: fsNow,   // the final review: the room is not drawn behind full screen
    get fsJustEnded() { return performance.now() - fsExitAt < 700; },   // round I: the Esc that left full screen is not also «leave ver»
    get state() { return { visivel: !bar.hidden && shown, emVer: inVer, som: !video.muted && video.volume > 0, volume: video.volume, tempo: video.currentTime, duracao: video.duration, pausa: video.paused, armado: armed, desbloqueios: unlocks, ecraInteiro: fsNow() }; }
  };
}
