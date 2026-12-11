/* mockup v6 — content. Titles and sentences are the v5 site's; every line the owner still has to write is marked placeholder. */

// local: the page is served from /mockup/ next to the repo's assets/; in the artifact the files are published under assets/
const BASE = /\/mockup\//.test(location.pathname) ? '../assets/' : 'assets/';
const LOCAL = /\/mockup\//.test(location.pathname) ? 'assets/' : 'assets/';
// round G: the portfolio's web media (media-build.mjs) — beside the repo locally (outside git), next to the page on the preview host
const MEDIA = /\/mockup\//.test(location.pathname) ? '../media/' : 'media/';
export const asset = p => (p.startsWith('data:') ? p : p.startsWith('mockup:') ? LOCAL + p.slice(7) : p.startsWith('media:') ? MEDIA + p.slice(6) : BASE + p);

export const PLACEHOLDER_LINE = 'Placeholder — one line on what Topper made.';

export const PROJECTS = [
  { title: 'Wuant — The One', cat: '3D animation', tab: '3d', clip: 'portfolio/clips/c64.mp4', poster: 'portfolio/clips/c64.jpg', walk: true },
  { title: 'Casino Solverde', cat: 'VFX', tab: 'vfx', clip: 'portfolio/clips/c52.mp4', poster: 'portfolio/clips/c52.jpg', walk: true },
  { title: 'LING', cat: 'Campaign', tab: 'campaign', clip: 'portfolio/clips/c36.mp4', poster: 'portfolio/clips/c36.jpg', walk: true },
  { title: 'Richie Campbell', cat: 'Editing', tab: 'editing', clip: 'portfolio/clips/c44.mp4', poster: 'portfolio/clips/c44.jpg', walk: false }
];
export const FILTERS = [['all', 'All'], ['3d', '3D'], ['vfx', 'VFX'], ['campaign', 'Campaign'], ['editing', 'Editing']];

/* round G: the Work page's four items are the four themes (portfolio.js) — the stage's hats, walls, big screen and swaps stay made for four.
   Each item holds its theme's chosen video (the first till the strip chooses another): its poster, its loop (clip: the walls, the flat page)
   and its film in HLS (film: the big screen, the player). A theme with no video yet (Film) shows «Coming soon». */
export { THEMES, VIDEOS } from './portfolio.js';
import { THEMES } from './portfolio.js';
let soonURL = null;
export function comingSoon() {   // a 1280 × 720 card in the Brand Kit's colours, drawn once
  if (soonURL) return soonURL; const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d');
  g.fillStyle = '#0c0c10'; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#f2f1ee'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '600 96px Jost, "Futura", "Trebuchet MS", sans-serif'; g.fillText('Coming soon', 640, 340);
  g.fillStyle = '#bdbbb6'; g.font = '500 30px Jost, "Futura", "Trebuchet MS", sans-serif'; g.fillText('FILM', 640, 430);
  return (soonURL = c.toDataURL('image/png'));
}
export const media = (id, f) => `media:portfolio/${id}/${f}`;
export const WORK = THEMES.map(t => {
  const it = { theme: t, key: t.key, tab: t.key, title: t.title, soon: !!t.soon || !t.videos.length, video: t.videos[0] || null, walk: false };
  Object.defineProperties(it, {
    cat: { get() { return this.video ? this.video.client : 'Coming soon'; } },
    poster: { get() { return this.video ? media(this.video.id, 'poster.jpg') : comingSoon(); } },
    posterS: { get() { return this.video ? media(this.video.id, 'poster-s.jpg') : comingSoon(); } },
    clip: { get() { return this.video ? media(this.video.id, 'loop.mp4') : ''; } },
    film: { get() { return this.video ? media(this.video.id, 'hls/master.m3u8') : ''; } },
    name: { get() { return this.video ? this.video.title : 'Coming soon'; } },
    // the theme's wall: its first video's poster and loop, whichever video the strip has chosen
    cover: { get() { return t.videos[0] ? media(t.videos[0].id, 'poster.jpg') : comingSoon(); } },
    coverClip: { get() { return t.videos[0] ? media(t.videos[0].id, 'loop.mp4') : ''; } }
  });
  return it;
});
export const WORK_FILTERS = [['all', 'All'], ...THEMES.map(t => [t.key, t.title])];

// [name, logo file in brand/clients/ or '' (the name is set as a wordmark until the logo exists)]
export const CLIENTS = [
  ['Riot Games', 'riot-games.svg'], ['Galp', 'galp.svg'], ['NOS', 'nos.svg'], ['Sporting CP', 'sporting-cp.png'],
  ['Federação Portuguesa de Futebol', 'fpf.svg'], ['Solverde', 'solverde.png'], ['Wuant', ''], ['Richie Campbell', ''], ['Delta Y', '']
];

export const COPY = {
  headline: 'We make images that move people.',
  sub: 'VFX, 3D and post-production for brands that want to be seen.',
  services: [
    ['3D, VFX & post-production', 'Animation, visual effects, compositing, grade and finishing for film, broadcast and digital.'],
    ['Adverts', 'From idea to final master: production and post for commercials that hold attention.'],
    ['Campaigns', 'Hero films, cutdowns and social assets built as one system across every format.']
  ],
  studioTitle: 'The trick is the craft.',
  studio1: 'Boutique VFX and motion design studio in Lisbon, working worldwide.',
  studio2: 'A small senior team that stays close to every frame — 3D, compositing, grade and finishing under one roof, so ideas survive all the way to the master.',
  clientsTitle: "Brands we've made things move for.",
  contactTitle: "Let's make something move.",
  email: 'info@topperdigital.xyz'
};

export const ACT_NAMES = ['The hat', 'Step inside', 'The stage', 'In good company', 'Daylight', "Let's talk"];

/* the opening film (v6.2): the logo boxes measured in the files, in normalized video coordinates (both films share the 3:2 framing).
   frame 0 — the frontal plastic logo; the still at 9.0 s — the glass logo with the dark glass hat on the «t» */
export const FILM = {
  src: () => innerWidth < 900 ? 'portfolio/clips/logo-reel-s.mp4' : 'portfolio/clips/logo-reel.mp4',
  vw: 1920, vh: 1280,
  logo0: { x0: 0.0911, y0: 0.3188, x1: 0.9068, y1: 0.6625 },
  still: 'mockup:opening-still.jpg', stillNoHat: 'mockup:opening-still-nohat.jpg', stillT: 9.0,
  logoStill: { x0: 0.0297, y0: 0.2898, x1: 0.9682, y1: 0.6875 },
  hatStill: { x0: 0.0297, y0: 0.2898, x1: 0.1276, y1: 0.4219 }
};
