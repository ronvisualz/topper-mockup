/* mockup v6, round G — the portfolio by theme (the owner's decision, 10 Dec: PORTEFOLIO-TEMAS.md). Titles and clients come from the owner's
   own file names; every line about what Topper made is still a placeholder. No browser globals here: the media build reads it too.
   src: a piece of the source file's name (in the owner's Portefólio folder) that finds it — for the media build only */
export const THEMES = [
  { key: 'commercials', title: 'Commercials', videos: [
    { id: 'fpf-nunca-sera-so-um-jogo', client: 'FPF', title: 'Nunca será só um jogo', tags: [], src: 'FPF NUNCASERASOUMJOGO' },
    { id: 'solverde', client: 'Casinos Solverde', title: 'Casinos Solverde', tags: [], src: 'FINAL V1 SHORT' }
  ] },
  { key: 'brand-films', title: 'Brand Films', videos: [
    { id: 'delta-y-weve-done-this-before', client: 'Delta Y', title: "We've done this before", tags: [], src: 'DELTA Y WE' },
    { id: 'fundacao-galp-muito-mais-que-energia', client: 'Fundação Galp', title: 'Muito mais que Energia', tags: [], src: 'Fundação Galp' }
  ] },
  { key: 'music', title: 'Music & Artists', videos: [
    { id: 'herlander-modo-incognito', client: 'Herlander', title: 'modo incógnito', tags: [], src: 'Herlander - modo' },
    { id: 'mizzy-miles-fim-do-nada-visualizers', client: 'Mizzy Miles', title: 'FIM DO NADA — visualizers', tags: ['3D animation'], src: 'Visualizers Mizzy Miles' },
    { id: 'mizzy-miles-fim-do-nada-trailer', client: 'Mizzy Miles', title: 'FIM DO NADA — album trailer', tags: [], src: 'FIM DO NADA Album Trailer' },
    { id: 'profjam-lon3r-johny-dove', client: 'ProfJam × LON3R JOHNY', title: 'DOVE', tags: [], src: 'ProfJam x LON3R JOHNY' },
    { id: 'instinto26-priceless', client: 'Instinto26', title: 'PRICELESS — album promo', tags: ['3D animation', 'VFX'], src: 'Instinto26' },
    { id: 'mike-el-nite-existencisensual', client: 'Mike El Nite', title: 'Existencisensual (É complicado)', tags: [], src: 'Mike El Nite' },
    { id: 'wunderland-blood-and-sorrow', client: 'WUNDERLAND ft. WUANT, casperrr', title: 'BLOOD & SORROW — lyric video', tags: [], src: 'BLOOD & SORROW' },
    { id: 'wunderland-fire-away', client: 'WUNDERLAND ft. WUANT, BLUNDER', title: 'Fire Away — lyric video', tags: [], src: 'Fire Away' },
    { id: 'wet-bed-gang-chapo', client: 'Wet Bed Gang', title: 'chapo (Bricks)', tags: ['VFX', '3D animation'], src: 'Wet Bed Gang' },
    { id: 'mizzy-miles-tour-intro', client: 'Mizzy Miles', title: 'Tour intro', tags: ['3D animation'], src: 'Intro Mizzy Miles tour' },
    { id: 'mizzy-miles-ninguem-entende-nada', client: 'Mizzy Miles', title: 'Ninguém Entende Nada feat. Teto & MC PH', tags: [], src: 'Ninguém Entende Nada' },
    { id: 'chico-da-tina-pressinhas', client: 'Chico da Tina', title: 'PRESSINHAS', tags: [], src: 'PRESSINHAS' }
  ] },
  // the Topper presentation film goes here when the owner delivers it; till then «Coming soon» and no strip
  { key: 'film', title: 'Film', soon: true, videos: [] }
];
export const VIDEOS = THEMES.flatMap(t => t.videos.map(v => ({ ...v, theme: t.key })));
// the HLS ladder (heights): a rung is made when the source is at least that tall; 2160 only from a 4K source
export const RUNGS = [360, 540, 720, 1080, 2160];
// the public preview (GitHub Pages) takes the rungs up to this height: up to 720 the copy was 1.16 GB, over Pages' 1 GB for a site; 540 ≈ 0.56 GB
export const PAGES_MAX = 540;
