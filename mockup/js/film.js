/* round G — a portfolio film in HLS, self-hosted (no video service): Safari and the iPhone play the playlist themselves; every other browser
   gets hls.js (jsDelivr, a fixed version), fetched once, and only when a film is first played — never in the room's own load.
   playFilm(video, url, { maxHeight }) — maxHeight caps the rungs (the big screen is a texture: 720 is plenty); anything not a playlist
   (a loop .mp4) is set straight. stopFilm(video) lets go of the player. filmOf(video): the url the element was last given (or null). */
const HLS_URL = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js';
let hlsP = null; const HLS_WAIT = 6000;
const players = new WeakMap(), urls = new WeakMap();
export function loadHls() {
  if (!hlsP) hlsP = new Promise((res, rej) => { if (window.Hls) return res(window.Hls); const s = document.createElement('script'); s.src = HLS_URL; s.async = true;
    // final review: a CDN that never answers is given up after HLS_WAIT (the browser's own player then, where there is one)
    const fail = () => { clearTimeout(to); hlsP = null; rej(new Error('hls.js did not load')); }, to = setTimeout(fail, HLS_WAIT);
    s.onload = () => { clearTimeout(to); if (window.Hls) res(window.Hls); else fail(); }; s.onerror = fail; document.head.appendChild(s); });
  return hlsP;
}
export const isPlaylist = url => /\.m3u8(\?|$)/.test(url || '');
export function filmOf(video) { return urls.get(video) || null; }
export function stopFilm(video) { const h = players.get(video); if (h) { try { h.destroy(); } catch (e) {} players.delete(video); } urls.delete(video); }
export async function playFilm(video, url, { maxHeight = Infinity } = {}) {
  stopFilm(video); urls.set(video, url);
  if (!url) { video.removeAttribute('src'); video.load(); return 'none'; }
  // hls.js wherever the browser has Media Source (it is what lets the big screen cap the rungs; Chrome now plays a playlist itself, and
  // then picks 4K for a texture); the browser's own player only where there is no Media Source (the iPhone before iOS 17.1)
  const mse = !!(window.MediaSource || window.ManagedMediaSource);
  if (!isPlaylist(url) || (!mse && video.canPlayType('application/vnd.apple.mpegurl'))) { video.src = url; video.load(); return 'native'; }
  let Hls; try { Hls = await loadHls(); } catch (e) { if (urls.get(video) === url) { if (video.canPlayType('application/vnd.apple.mpegurl')) { video.src = url; video.load(); return 'native'; } video.dispatchEvent(new CustomEvent('filmerror', { detail: 'hls.js' })); } return 'error'; }
  if (urls.get(video) !== url) return 'stale';   // another film asked for meanwhile
  if (!Hls.isSupported()) { video.src = url; video.load(); return 'native'; }
  const h = new Hls({ startLevel: -1, capLevelToPlayerSize: false, maxBufferLength: 20, maxMaxBufferLength: 40 });
  players.set(video, h);
  h.on(Hls.Events.MANIFEST_PARSED, (_, d) => { if (maxHeight < Infinity) { const ok = d.levels.map((l, i) => (l.height <= maxHeight ? i : -1)).filter(i => i >= 0); if (ok.length) h.autoLevelCapping = Math.max(...ok); } });
  h.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) video.dispatchEvent(new CustomEvent('filmerror', { detail: d.type })); });
  h.loadSource(url); h.attachMedia(video);
  return 'hls.js';
}
