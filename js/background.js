'use strict';
// The page background: an original pixel-art sea floor, with sharks circling a sunken ship. It's drawn small on a canvas
// behind the page and shown at 4x. The scene is drawn once for each window size; only the sharks and bubbles move.
{
  const PIXEL = 4;
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];   // the dither pattern for shading
  const threshold = (x, y) => (BAYER[((y % 4 + 4) % 4) * 4 + (x % 4 + 4) % 4] + .5) / 16;
  // A repeatable "random" sequence, so the scene looks the same on every visit.
  const random = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  const canvas = document.createElement('canvas'), still = document.createElement('canvas');
  canvas.id = 'background';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const g = canvas.getContext('2d'), s = still.getContext('2d');
  let W = 0, H = 0, sharks = [], bubbles = [], step = 0;

  const box = (c, x, y, w, h, color) => { c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };

  // A shark facing right. a is its back, t its tail, b its belly, e its eye and m its gills.
  const SHARK = [
    '.............a................',
    '............aa................',
    't..........aaa................',
    'tt.......aaaaaaaaaa...........',
    '.tt...aaaaaaaaaaaaaaaaa.......',
    '..ttaaaaaaaaaaaaaamaaaaeaa....',
    '..ttaaaaaaaaaaaaaamaaaaaaaaa..',
    '.tt..bbbbbbbbbbbbbmbbbbbbbb...',
    'tt......bbbbaaabbbbbbbb.......',
    't..........aaa................',
    '..........aa..................',
  ];
  const NEAR = { a: '#4d6f86', t: '#4d6f86', b: '#9db8c4', e: '#06131c', m: '#2f4a5e' };
  const FAR = { a: '#14465c', t: '#14465c', b: '#1a5269', e: '#14465c', m: '#14465c' };

  // Dark water at the bottom, brighter near the surface, with shafts of light coming down.
  function water() {
    const image = s.createImageData(W, H);
    const rgb = ['#04141f', '#06202f', '#093246', '#0e4a60', '#17687c'].map(hex => [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16)));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const slant = x + y * .45, depth = y / H;
      const shaft = Math.max(0, Math.sin(slant / 23) + Math.sin(slant / 9.5 + 2) * .5 - .55) * .24 * Math.max(0, 1 - depth * 1.25);
      const v = Math.max(0, Math.min(.9999, .72 - depth * .8 + shaft)) * (rgb.length - 1), k = Math.floor(v);
      image.data.set([...rgb[v - k > threshold(x, y) ? k + 1 : k], 255], (y * W + x) * 4);
    }
    s.putImageData(image, 0, 0);
  }

  // The sea floor: its height above the bottom at each x.
  function hills(r, base, swell, length) {
    const a = r() * 99, b = r() * 99;
    return Array.from({ length: W }, (_, x) => base + Math.sin(x / length + a) * swell + Math.sin(x / length * 2.7 + b) * swell * .4);
  }
  const ground = (heights, color, edge) => heights.forEach((h, x) => {
    box(s, x, H - h, 1, h + 1, color);
    if (edge) box(s, x, H - Math.round(h), 1, 1, edge);
  });

  // A broken ship lying on the floor, its mast leaning.
  function wreck(x, y) {
    const wood = '#0c2532', plank = '#143647', hole = '#04121b';
    for (let k = 0; k < 44; k++) {
      const top = k < 8 ? -8 + k * .4 : k > 35 ? -(k - 35) * 1.1 : 0, keel = Math.sqrt(Math.max(0, 1 - ((k - 22) / 23) ** 2)) * 15;
      box(s, x + k, y - 15 + top + k * .12, 1, keel - top + 3, wood);
      if (k % 2 || k < 30) { box(s, x + k, y - 12 + k * .12, 1, 1, plank); box(s, x + k, y - 7 + k * .12, 1, keel > 8 ? 1 : 0, plank); }
      box(s, x + k, y - 15 + top + k * .12, 1, 1, '#1c475b');
    }
    for (const [i, j, w, h] of [[12, -10, 6, 5], [15, -12, 3, 2], [29, -7, 4, 3]]) box(s, x + i, y + j, w, h, hole);
    for (let k = 0; k < 34; k++) box(s, x + 19 + k * .28, y - 13 - k, 2, 1, wood);
    for (let k = -9; k < 10; k++) box(s, x + 26 + k, y - 37 + k * .3, 1, 2, wood);
    for (let k = 0; k < 8; k++) box(s, x + 18 + k * 2, y - 37 + k * .8, 2, 5 + (k * 7) % 6, '#123244');   // a torn sail
  }

  function kelp(x, y, length, r) {
    const bend = r() * 9, color = r() < .5 ? '#0b3a35' : '#0e4a3e';
    for (let k = 0; k < length; k++) {
      const at = x + Math.sin(k / 7 + bend) * 2.5;
      box(s, at, y - k, 2, 1, color);
      if (k % 5 === 2) box(s, at + (k % 2 ? 2 : -3), y - k, 3, 2, color);
    }
  }

  function coral(x, y, color, r) {
    box(s, x, y - 5, 2, 6, color);
    for (const side of [-1, 1]) { const h = 3 + r() * 4; box(s, x + side * 3, y - 3 - h, 2, h, color); box(s, x + (side < 0 ? -3 : 1), y - 4, 4, 2, color); }
  }

  // An open chest of gold, for the loan sharks.
  function chest(x, y) {
    box(s, x, y - 7, 13, 8, '#4a2f17'); box(s, x, y - 7, 13, 1, '#7a5228'); box(s, x, y - 4, 13, 1, '#2c1b0d');
    box(s, x + 1, y - 13, 12, 4, '#3a2412'); box(s, x + 1, y - 13, 12, 1, '#6e4824');
    box(s, x + 1, y - 9, 11, 2, '#c8962c'); box(s, x + 3, y - 10, 6, 1, '#f2c84b'); box(s, x + 6, y - 5, 2, 2, '#c8962c');
    for (const [i, j] of [[-3, 0], [15, 0], [17, 1], [-5, 1]]) box(s, x + i, y + j, 2, 1, '#e0b13c');
  }

  function drawScene() {
    const r = random(12), narrow = W < 240;
    water();
    ground(hills(r, H * .25, H * .03, 46), '#072636');
    const middle = hills(r, H * .17, H * .02, 33);
    if (!narrow) wreck(W * .035, H - middle[Math.floor(W * .1)] + 5);
    ground(middle, '#061d2a', '#0d3547');
    const near = hills(r, H * .08, 3, 25), at = x => H - near[Math.max(0, Math.min(W - 1, Math.floor(x)))];
    for (let x = 3; x < W; x += 5 + r() * 13) {   // taller kelp at the sides, where the page's panels don't cover it
      const side = Math.abs(x / W - .5) * 2;
      kelp(x, at(x) + 3, 7 + r() * 9 + (side > .72 ? H * .2 * r() : 0), r);
    }
    for (let x = 10; x < W; x += 22 + r() * 30) coral(x, at(x) + 2, ['#6b2d4a', '#7a4326', '#4b3570'][Math.floor(r() * 3)], r);
    ground(near, '#04121b', '#12394a');
    chest(W * (narrow ? .72 : .87), at(W * (narrow ? .72 : .87)) + 3);
    sharks = Array.from({ length: narrow ? 3 : 7 }, (_, k) => {
      const far = k % 2 === 1;
      return { far, x: r() * (W + 60), y: H * (far ? .3 + r() * .35 : .42 + r() * .36), speed: (far ? .5 : 1) * (k % 4 < 2 ? 1 : -1), phase: r() * 9 };
    }).sort((a, b) => b.far - a.far);
    bubbles = Array.from({ length: narrow ? 8 : 18 }, () => ({ x: r() < .5 ? r() * W * .2 : W - r() * W * .2, y: r() * H, size: r() < .3 ? 2 : 1, phase: r() * 9 }));
  }

  function shark({ far, x, y, speed, phase }) {
    const colors = far ? FAR : NEAR, length = SHARK[0].length, span = W + length * 2;
    const left = Math.round(((x + step * speed) % span + span) % span) - length, top = Math.round(y + Math.sin(step / 11 + phase) * 3);
    const wag = (step >> 1) % 2;   // the tail flicks up and down
    SHARK.forEach((row, j) => [...row].forEach((c, i) => {
      if (c === '.') return;
      g.fillStyle = colors[c];
      g.fillRect(left + (speed > 0 ? i : length - 1 - i), top + j + (c === 't' && i < 3 ? wag : 0), 1, 1);
    }));
  }

  function bubble({ x, y, size, phase }) {
    const up = ((y - step * .8) % H + H) % H;
    box(g, x + Math.sin(step / 4 + phase) * 2, up, size, size, size > 1 ? '#5fa9bd' : '#3b8399');
  }

  function draw() {
    g.drawImage(still, 0, 0);
    sharks.forEach(shark);
    bubbles.forEach(bubble);
    g.fillStyle = 'rgba(0, 0, 0, .15)';   // a little darker, so the page stands out
    g.fillRect(0, 0, W, H);
  }

  function fit() {
    const w = Math.ceil(innerWidth / PIXEL), h = Math.ceil(innerHeight / PIXEL);
    // Phones change the window's height as the address bar hides and shows. Don't redraw for that.
    if (w === W && h <= H && h > H * .75) return;
    W = canvas.width = still.width = w;
    H = canvas.height = still.height = h;
    canvas.style.width = W * PIXEL + 'px';
    canvas.style.height = H * PIXEL + 'px';
    drawScene();
    draw();
  }
  addEventListener('resize', fit);
  fit();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => { if (!document.hidden) { step++; draw(); } }, 200);
}
