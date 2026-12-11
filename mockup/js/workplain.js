/* mockup v6 — round I (I-DESIGN 3): the Work page for a device with no 3D at all (no WebGL, software drawing only, or «No 3D» in the
   mockup bar). The four themes, each with its films (poster, client, title); a click plays the film in the page's player (the lightbox).
   No stage, no curtains, no red: the Brand Kit's dark ground (#0C0C10) and its light ink. A slow device never comes here (step 3). */
import { $, esc } from './util.js';
import { WORK, media, asset } from './data.js';

export function createWorkPlain(root) {
  const el = $('.k-plain', root), list = $('.kp-list', el), note = $('.k3-note', el);
  list.innerHTML = WORK.map(p => `<section class="kp-theme" aria-labelledby="kp-${p.key}"><h2 id="kp-${p.key}">${esc(p.title)}</h2>` +
    (p.theme.videos.length
      ? '<ul class="kp-films">' + p.theme.videos.map((v, i) => `<li><button type="button" class="kp-film" data-k="${p.key}" data-i="${i}">` +
          `<img src="${asset(media(v.id, 'poster-s.jpg'))}" alt="" loading="lazy" decoding="async" width="640" height="360">` +
          `<span class="kp-client">${esc(v.client)}</span><span class="kp-title">${esc(v.title)}</span></button></li>`).join('') + '</ul>'
      : '<p class="kp-soon">Coming soon</p>') + '</section>').join('');
  // the page's player takes the same item the 3D stage hands it: the film, its poster and its video (the lightbox resolves the paths)
  list.addEventListener('click', e => {
    const b = e.target.closest('.kp-film'); if (!b) return;
    const p = WORK.find(q => q.key === b.dataset.k), v = p && p.theme.videos[+b.dataset.i]; if (!v) return;
    document.dispatchEvent(new CustomEvent('watch', { detail: { title: v.title, cat: v.client, video: v, film: media(v.id, 'hls/master.m3u8'), poster: media(v.id, 'poster.jpg') } }));
  });
  return {
    enter(text = '') { el.hidden = false; root.classList.add('plain'); note.hidden = !text; note.textContent = text; },
    leave() { el.hidden = true; root.classList.remove('plain'); }
  };
}
