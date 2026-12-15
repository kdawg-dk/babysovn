// Knappens bevægelse. Styres af JavaScript i stedet for CSS-animationer, så det også vises,
// hvis telefonen har slået browserens animationer fra.
//  · Når barnet sover: Ånde – et blødt skær inde i ringen tones op og ned (6 sekunder pr. åndedrag).
//  · Når barnet er vågent: bølger – ni bløde bølger på kantens inderside hopper hver for sig med
//    skiftende højde og vandrer lidt frem og tilbage. De fader ud mod midten og rører ikke teksten.
// Farve og styrke for bølgerne kommer fra temaet (--wave og --wave-alpha i index.html).
const STEP = 33; // ca. 30 opdateringer pr. sekund er rigeligt og skåner batteriet
const BREATH_PERIOD = 6000;
const TAU = Math.PI * 2;

// Bølgernes opførsel (valgt ud fra afprøvning: variant D med 9 bølger)
const WAVES = {
  n: 9,
  width: 0.3, // bølgens bredde i radianer
  hop: [1.0, 1.8], // et hops varighed i sekunder
  rest: [0.0, 0.6], // pause mellem hop
  peak: [0.35, 1.0], // hoppets højde, ny for hvert hop
  amp: 0.23, // største højde i forhold til radius
  base: 0.035, // fast skær ved kanten
  wander: 0.35, // hvor langt bølgerne vandrer frem og tilbage (radianer)
  layers: 12, // tynde lag, der bliver svagere indad, så bølgerne fader ud mod midten
};
const rnd = (a, b) => a + Math.random() * (b - a);
const lobes = Array.from({ length: WAVES.n }, (_, i) => ({
  th: (i / WAVES.n) * TAU + rnd(-0.15, 0.15),
  start: -rnd(0, 2),
  hop: rnd(...WAVES.hop),
  rest: rnd(...WAVES.rest),
  peak: rnd(...WAVES.peak),
  wph: rnd(0, TAU),
  wsp: rnd(0.15, 0.35),
}));

// Højden af én bølge nu. Ved hvert nyt hop vælges ny højde, ny varighed og ny pause.
function lobeHeight(L, t) {
  while (t > L.start + L.hop + L.rest) {
    L.start += L.hop + L.rest;
    L.hop = rnd(...WAVES.hop);
    L.rest = rnd(...WAVES.rest);
    L.peak = rnd(...WAVES.peak);
  }
  const p = (t - L.start) / L.hop;
  return p >= 0 && p <= 1 ? L.peak * Math.pow(Math.sin(Math.PI * p), 1.4) : 0;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '').trim(),
    n = parseInt(h.length === 3 ? [...h].map(c => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawWaves(canvas, t) {
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1,
    size = Math.round(canvas.clientWidth * dpr);
  if (!size) return;
  if (canvas.width !== size) canvas.width = canvas.height = size;
  const R = size / 2,
    rr = R - dpr;
  const cs = getComputedStyle(canvas),
    [r, g, b] = hexToRgb(cs.getPropertyValue('--wave') || '#6E8D5C'),
    alpha = parseFloat(cs.getPropertyValue('--wave-alpha')) || 0.35;
  const hs = lobes.map(L => lobeHeight(L, t));
  const centers = lobes.map(L => L.th + WAVES.wander * Math.sin(L.wph + L.wsp * TAU * t));
  const N = 160,
    dep = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * TAU;
    let s = WAVES.base;
    for (let j = 0; j < lobes.length; j++) {
      let x = (((th - centers[j]) % TAU) + TAU) % TAU;
      if (x > Math.PI) x -= TAU;
      s += WAVES.amp * hs[j] * Math.exp(-(x * x) / (2 * WAVES.width * WAVES.width));
    }
    dep[i] = s * R;
  }
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = `rgba(${r},${g},${b},${alpha / WAVES.layers})`;
  for (let l = 1; l <= WAVES.layers; l++) {
    const f = Math.pow(l / WAVES.layers, 1.6);
    ctx.beginPath();
    ctx.arc(R, R, rr, 0, TAU);
    for (let i = N; i >= 0; i--) {
      const th = (i / N) * TAU,
        r0 = rr - dep[i] * f,
        x = R + Math.cos(th) * r0,
        y = R + Math.sin(th) * r0;
      if (i === N) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill('evenodd');
  }
}

let last = 0;
function frame(now) {
  if (now - last >= STEP) {
    last = now;
    const orb = document.querySelector('.orb');
    if (orb && orb.classList.contains('sleeping'))
      orb.style.setProperty('--breath', ((1 - Math.cos((TAU * now) / BREATH_PERIOD)) / 2).toFixed(3));
    const fx = orb && orb.querySelector('.orbfx');
    if (fx) drawWaves(fx, now / 1000);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
