/* Generates the DEMO photos in public/demo as real JPEG files.
 * Scenes are drawn procedurally so the repo has no licensing concerns.
 * streetlight-fake.jpg is a lightly re-edited copy of streetlight-broken.jpg
 * with an old EXIF DateTimeOriginal, used to demonstrate evidence flags.
 * Run: node scripts/generate-demo-images.cjs
 */
const fs = require('fs');
const path = require('path');
const jpeg = require(path.join(__dirname, '../../deck_src/node_modules/jpeg-js'));

const W = 640;
const H = 480;
const OUT = path.join(__dirname, '../public/demo');
fs.mkdirSync(OUT, { recursive: true });

function canvas() {
  return { data: Buffer.alloc(W * H * 4, 255) };
}
function px(c, x, y, r, g, b, a = 1) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  c.data[i] = c.data[i] * (1 - a) + r * a;
  c.data[i + 1] = c.data[i + 1] * (1 - a) + g * a;
  c.data[i + 2] = c.data[i + 2] * (1 - a) + b * a;
  c.data[i + 3] = 255;
}
function rect(c, x0, y0, w, h, col, a = 1) {
  for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++)
    for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) px(c, x, y, col[0], col[1], col[2], a);
}
function vgrad(c, y0, y1, top, bot) {
  for (let y = y0; y < y1; y++) {
    const t = (y - y0) / Math.max(1, y1 - y0);
    const col = top.map((v, k) => v + (bot[k] - v) * t);
    for (let x = 0; x < W; x++) px(c, x, y, col[0], col[1], col[2]);
  }
}
function glow(c, cx, cy, rad, col, strength) {
  for (let y = cy - rad; y < cy + rad; y++)
    for (let x = cx - rad; x < cx + rad; x++) {
      const d = Math.hypot(x - cx, y - cy) / rad;
      if (d < 1) px(c, x, y, col[0], col[1], col[2], strength * (1 - d) * (1 - d));
    }
}
function circle(c, cx, cy, r, col) {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++) if (Math.hypot(x - cx, y - cy) <= r) px(c, x, y, ...col);
}
function poly(c, pts, col, a = 1) {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.ceil(xs[k]); x <= xs[k + 1]; x++) px(c, x, y, col[0], col[1], col[2], a);
  }
}
function noise(c, amt, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < c.data.length; i += 4) {
    const n = (rnd() - 0.5) * amt;
    for (let k = 0; k < 3; k++) c.data[i + k] = Math.max(0, Math.min(255, c.data[i + k] + n));
  }
}
function crack(c, x, y, len, seed) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < len; i++) {
    rect(c, Math.round(x), Math.round(y), 3, 3, [40, 36, 32]);
    x += rnd() * 4 - 1;
    y += rnd() * 3 - 1.5;
  }
}

// ---- scenes ----
function streetlight(lit) {
  const c = canvas();
  vgrad(c, 0, 260, lit ? [24, 30, 52] : [10, 12, 20], lit ? [60, 64, 84] : [22, 24, 32]);
  rect(c, 0, 150, 120, 110, [18, 18, 24]);
  rect(c, 470, 120, 170, 140, [20, 20, 26]);
  poly(c, [[0, 480], [640, 480], [400, 260], [240, 260]], lit ? [92, 88, 84] : [30, 30, 34]);
  rect(c, 0, 260, 240, 220, lit ? [70, 66, 60] : [26, 26, 28]);
  rect(c, 400, 260, 240, 220, lit ? [70, 66, 60] : [26, 26, 28]);
  rect(c, 150, 80, 10, 300, [50, 52, 58]);
  rect(c, 150, 80, 90, 8, [50, 52, 58]);
  rect(c, 222, 88, 30, 12, lit ? [255, 236, 170] : [60, 60, 62]);
  if (lit) {
    glow(c, 237, 100, 90, [255, 226, 150], 0.9);
    poly(c, [[222, 100], [252, 100], [380, 470], [100, 470]], [255, 220, 140], 0.35);
    glow(c, 240, 420, 200, [255, 214, 140], 0.45);
  }
  for (let i = 0; i < 6; i++) rect(c, 312, 300 + i * 32, 16, 18, lit ? [220, 214, 190] : [70, 70, 64]);
  return c;
}
function footpath(fixed) {
  const c = canvas();
  vgrad(c, 0, 180, [168, 190, 210], [210, 220, 228]);
  rect(c, 0, 120, 640, 70, [120, 128, 110]);
  poly(c, [[0, 480], [380, 480], [330, 190], [250, 190]], [150, 146, 140]);
  poly(c, [[380, 480], [640, 480], [640, 190], [330, 190]], [80, 82, 86]);
  for (let y = 210; y < 480; y += 40) rect(c, 0, y, 640, 3, [110, 106, 100], 0.8);
  if (!fixed) {
    rect(c, 90, 330, 140, 90, [70, 60, 50]);
    crack(c, 120, 260, 120, 7);
    crack(c, 200, 300, 90, 11);
    circle(c, 160, 375, 30, [40, 34, 28]);
  } else {
    rect(c, 60, 300, 220, 140, [178, 174, 166]);
    for (let x = 60; x < 280; x += 44) rect(c, x, 300, 2, 140, [140, 136, 130]);
    rect(c, 300, 200, 8, 280, [240, 200, 40]);
  }
  return c;
}
function pothole(fixed) {
  const c = canvas();
  vgrad(c, 0, 200, [190, 205, 220], [220, 226, 230]);
  rect(c, 0, 170, 640, 40, [96, 120, 90]);
  rect(c, 0, 200, 640, 280, fixed ? [44, 44, 48] : [96, 94, 92]);
  for (let x = 0; x < 640; x += 90) rect(c, x, 330, 50, 8, [235, 235, 220]);
  if (!fixed) {
    for (let y = 360; y < 450; y++) for (let x = 360; x < 560; x++) {
      const d = ((x - 460) / 100) ** 2 + ((y - 405) / 45) ** 2;
      if (d < 1) px(c, x, y, 52, 44, 36);
    }
    glow(c, 470, 410, 40, [120, 130, 140], 0.5);
  } else {
    rect(c, 340, 350, 240, 110, [24, 24, 26]);
    rect(c, 40, 230, 220, 230, [236, 196, 50]);
    for (let x = 40; x < 260; x += 40) rect(c, x, 230, 18, 230, [30, 30, 30]);
    rect(c, 0, 0, 640, 170, [120, 150, 190]);
  }
  return c;
}
function drain(fixed) {
  const c = canvas();
  vgrad(c, 0, 220, [150, 170, 190], [200, 205, 210]);
  rect(c, 0, 220, 640, 260, [120, 116, 108]);
  rect(c, 0, 300, 640, 80, fixed ? [214, 214, 208] : [30, 34, 30]);
  if (fixed) { rect(c, 0, 380, 640, 100, [196, 192, 182]); rect(c, 0, 0, 320, 220, [92, 130, 90]); }
  if (fixed) for (let x = 0; x < 640; x += 64) rect(c, x, 300, 4, 80, [60, 62, 66]);
  else for (let x = 20; x < 640; x += 120) rect(c, x, 330, 60, 20, [60, 80, 52]);
  rect(c, 0, 280, 640, 20, [170, 166, 156]);
  return c;
}
function underpass(lit) {
  const c = canvas();
  rect(c, 0, 0, 640, 480, lit ? [96, 98, 104] : [14, 14, 18]);
  poly(c, [[0, 0], [640, 0], [460, 160], [180, 160]], lit ? [130, 132, 138] : [22, 22, 26]);
  rect(c, 180, 160, 280, 200, lit ? [200, 196, 180] : [6, 6, 8]);
  poly(c, [[0, 480], [640, 480], [460, 360], [180, 360]], lit ? [150, 146, 140] : [28, 28, 30]);
  if (lit) for (let x = 60; x < 640; x += 130) { rect(c, x, 40, 70, 10, [255, 250, 230]); glow(c, x + 35, 50, 70, [255, 246, 220], 0.7); }
  return c;
}

// ---- EXIF writer (DateTimeOriginal only) ----
function exifSegment(date) {
  const str = Buffer.from(date + '\0', 'ascii'); // 20 bytes
  const tiff = Buffer.alloc(44 + str.length);
  tiff.write('II', 0, 'ascii');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8); // IFD0 entries
  tiff.writeUInt16LE(0x8769, 10);
  tiff.writeUInt16LE(4, 12);
  tiff.writeUInt32LE(1, 14);
  tiff.writeUInt32LE(26, 18);
  tiff.writeUInt32LE(0, 22);
  tiff.writeUInt16LE(1, 26); // Exif IFD entries
  tiff.writeUInt16LE(0x9003, 28);
  tiff.writeUInt16LE(2, 30);
  tiff.writeUInt32LE(str.length, 32);
  tiff.writeUInt32LE(44, 36);
  tiff.writeUInt32LE(0, 40);
  str.copy(tiff, 44);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const head = Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 0xff]);
  return Buffer.concat([head, body]);
}
function save(name, c, exifDate) {
  noise(c, 6, name.length * 97);
  let buf = jpeg.encode({ data: c.data, width: W, height: H }, 86).data;
  if (exifDate) buf = Buffer.concat([buf.subarray(0, 2), exifSegment(exifDate), buf.subarray(2)]);
  fs.writeFileSync(path.join(OUT, name), buf);
  return c;
}

// aHash approximation (matches the app: grayscale, 8x8 box mean)
function ahash(c) {
  const g = [];
  for (let by = 0; by < 8; by++) for (let bx = 0; bx < 8; bx++) {
    let s = 0, n = 0;
    for (let y = by * 60; y < by * 60 + 60; y++) for (let x = bx * 80; x < bx * 80 + 80; x++) {
      const i = (y * W + x) * 4;
      s += 0.299 * c.data[i] + 0.587 * c.data[i + 1] + 0.114 * c.data[i + 2]; n++;
    }
    g.push(s / n);
  }
  const m = g.reduce((a, b) => a + b) / 64;
  return g.map((v) => (v >= m ? 1 : 0));
}

const out = {};
out['streetlight-broken.jpg'] = save('streetlight-broken.jpg', streetlight(false));
out['streetlight-fixed.jpg'] = save('streetlight-fixed.jpg', streetlight(true));
const fake = streetlight(false);
for (let i = 0; i < fake.data.length; i += 4) for (let k = 0; k < 3; k++) fake.data[i + k] = Math.min(255, fake.data[i + k] + 8);
out['streetlight-fake.jpg'] = save('streetlight-fake.jpg', fake, '2024:03:14 18:22:05');
out['footpath-broken.jpg'] = save('footpath-broken.jpg', footpath(false));
out['footpath-fixed.jpg'] = save('footpath-fixed.jpg', footpath(true));
out['pothole.jpg'] = save('pothole.jpg', pothole(false));
out['pothole-fixed.jpg'] = save('pothole-fixed.jpg', pothole(true));
out['drain-open.jpg'] = save('drain-open.jpg', drain(false));
out['drain-fixed.jpg'] = save('drain-fixed.jpg', drain(true));
out['underpass-dark.jpg'] = save('underpass-dark.jpg', underpass(false));
out['underpass-lit.jpg'] = save('underpass-lit.jpg', underpass(true));

const names = Object.keys(out);
const hs = names.map((n) => ahash(out[n]));
console.log('aHash Hamming distances (<=5 = near-duplicate):');
names.forEach((a, i) => names.forEach((b, j) => {
  if (j > i) {
    const d = hs[i].reduce((s, v, k) => s + (v !== hs[j][k] ? 1 : 0), 0);
    if (d <= 10) console.log(`  ${d}\t${a} vs ${b}`);
  }
}));
