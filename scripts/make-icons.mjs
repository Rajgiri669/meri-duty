// Draws the app's icon, Android adaptive icon, splash image and favicon: the duty lens, the same
// black glass and champagne ring as src/ui/Dial.tsx, with the eye open in the middle. No image
// library is needed.//
//   node scripts/make-icons.mjs
//
// Shapes are described by a "distance to the edge" function in a 240 × 240 space, which gives
// smooth edges at any size. A colour is either one colour or a function of the place (a gradient).

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

// ---------- colours that change from place to place ----------

/** stops: [[0..1, '#hex'], ...] → a function from 0..1 to a colour. */
function ramp(stops) {
  const pts = stops.map(([at, hex]) => [at, rgb(hex)]);
  return (t) => {
    if (t <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (t <= pts[i][0]) {
        const [t0, a] = pts[i - 1];
        const [t1, b] = pts[i];
        const u = (t - t0) / (t1 - t0);
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      }
    }
    return pts[pts.length - 1][1];
  };
}

/** Lightest at (cx, cy), changing outwards until `r` away. */
const radial = (cx, cy, r, stops) => {
  const at = ramp(stops);
  return (x, y) => at(Math.hypot(x - cx, y - cy) / r);
};

/** Changing along the line from (x0, y0) to (x1, y1). */
const linear = (x0, y0, x1, y1, stops) => {
  const at = ramp(stops);
  const dx = x1 - x0;
  const dy = y1 - y0;
  return (x, y) => at(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy));
};

/** Champagne catching the light: bright, deep, bright again. */
const BRASS = [
  [0, '#FBEBCB'],
  [0.3, '#C79A4E'],
  [0.55, '#F3E0BC'],
  [0.8, '#9A7232'],
  [1, '#E3C68E'],
];

/** The black the app opens on: lighter where the light falls, deep at the corners. */
const STAGE = radial(96, 78, 235, [
  [0, '#151A28'],
  [0.5, '#0A0D16'],
  [1, '#04060B'],
]);

// ---------- shapes: (x, y) → distance to the edge, negative inside ----------

const disc = (cx, cy, r) => (x, y) => Math.hypot(x - cx, y - cy) - r;
const oval = (cx, cy, rx, ry) => (x, y) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
const outline = (shape, width) => (x, y) => Math.abs(shape(x, y)) - width / 2;

/** A rounded bar, drawn in a frame turned by `deg` around (ox, oy). */
function bar(x0, y0, w, h, radius, deg, ox, oy) {
  const a = (-deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  return (x, y) => {
    const dx = x - ox;
    const dy = y - oy;
    const qx = Math.abs(dx * cos - dy * sin - cx) - (w / 2 - radius);
    const qy = Math.abs(dx * sin + dy * cos - cy) - (h / 2 - radius);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
  };
}

/** A curved line with round ends (a cubic curve through four control points). */
function curve(p0, p1, p2, p3, width) {
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return (x, y) => {
    let best = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const vx = bx - ax;
      const vy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
      best = Math.min(best, Math.hypot(x - ax - t * vx, y - ay - t * vy));
    }
    return best - width / 2;
  };
}

// ---------- the drawing ----------

/** The almond of an eye: what is inside both of two big discs, one above the other. */
const almond = (cx, cy, halfWidth, halfHeight) => {
  const r = (halfWidth * halfWidth + halfHeight * halfHeight) / (2 * halfHeight);
  const k = r - halfHeight;
  const a = disc(cx, cy + k, r);
  const b = disc(cx, cy - k, r);
  return (x, y) => Math.max(a(x, y), b(x, y));
};

/**
 * `bold` thickens the fine lines so that they survive at launcher-icon size. `glow` puts a warm
 * light behind the lens, for where the picture stands on a flat colour.
 */
export function lensLayers(bold, glow) {
  const k = bold ? 1.6 : 1;
  const gold = linear(40, 30, 200, 210, BRASS);
  const eye = almond(120, 120, 62, 25);
  // Whatever is drawn inside the eye is cut to its shape, the way an eyelid cuts it.
  const inEye = (shape) => (x, y) => Math.max(shape(x, y), eye(x, y));
  return [
    ...(glow ? [{ shape: disc(120, 120, 112), color: '#E0BC80', alpha: 0.3, soft: 46 }] : []),
    // the shadow the lens throws
    { shape: disc(121, 130, 108), color: '#04060C', alpha: 0.6, soft: 20 },
    // the black glass, and the champagne hairline around its edge
    {
      shape: disc(120, 120, 110),
      color: radial(92, 84, 170, [
        [0, '#3A4159'],
        [0.45, '#1B2032'],
        [1, '#0B0E16'],
      ]),
    },
    { shape: outline(disc(120, 120, 108), 4 * k), color: gold },
    // the ring of light: a duty gone all the way round
    { shape: outline(disc(120, 120, 94), 6.5 * k), color: gold },
    // the eye
    { shape: eye, color: radial(104, 106, 80, [
        [0, '#1B2033'],
        [1, '#05070D'],
      ]) },
    { shape: inEye(disc(120, 120, 29)), color: radial(112, 112, 32, [
        [0, '#FFEFCE'],
        [0.45, '#DDB163'],
        [1, '#8A6428'],
      ]) },
    { shape: inEye(outline(disc(120, 120, 22), 2.4 * k)), color: '#FFE6B4' },
    { shape: inEye(disc(120, 120, 10)), color: '#04060C' },
    { shape: disc(113, 113, 4.6), color: '#FFFFFF' },
    { shape: outline(eye, 3.4 * k), color: gold },
    // the light lying across the top of the glass
    { shape: curve([34, 84], [48, 52], [80, 30], [116, 26], 5 * k), color: '#FFFFFF', alpha: 0.2 },
  ];
}

/** One flat colour, for Android's "themed icons": only the outline of the picture matters. */
export function silhouetteLayers() {
  const color = '#FFFFFF';
  const eye = almond(120, 120, 62, 24);
  return [
    { shape: outline(disc(120, 120, 105), 9), color },
    { shape: outline(eye, 9), color },
    { shape: disc(120, 120, 20), color },
  ];
}

// ---------- painting and saving ----------

function paint({ size, scale, background, layers }) {
  const px = new Float64Array(size * size * 4); // premultiplied r, g, b, a
  const shift = size / 2 - 120 * scale;
  const fillOf = (color) => {
    if (typeof color === 'function') return color;
    const one = rgb(color);
    return () => one;
  };
  if (background) {
    const fill = fillOf(background);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const [r, g, b] = fill((i + 0.5 - shift) / scale, (j + 0.5 - shift) / scale);
        px.set([r, g, b, 1], (j * size + i) * 4);
      }
    }
  }
  for (const layer of layers) {
    const fill = fillOf(layer.color);
    const alpha = layer.alpha ?? 1;
    // `soft` is how wide the edge fades, in drawing units: a shadow or a glow. Otherwise one pixel.
    const edge = layer.soft ? 1 / layer.soft : scale;
    for (let j = 0; j < size; j++) {
      const y = (j + 0.5 - shift) / scale;
      for (let i = 0; i < size; i++) {
        const x = (i + 0.5 - shift) / scale;
        const cover = Math.max(0, Math.min(1, 0.5 - layer.shape(x, y) * edge)) * alpha;
        if (cover <= 0) continue;
        const [r, g, b] = fill(x, y);
        const o = (j * size + i) * 4;
        px[o] = r * cover + px[o] * (1 - cover);
        px[o + 1] = g * cover + px[o + 1] * (1 - cover);
        px[o + 2] = b * cover + px[o + 2] * (1 - cover);
        px[o + 3] = cover + px[o + 3] * (1 - cover);
      }
    }
  }
  return px;
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  let c = 0xffffffff;
  for (const byte of body) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

function png(px, size, withAlpha) {
  const n = withAlpha ? 4 : 3;
  const raw = Buffer.alloc(size * (size * n + 1));
  for (let j = 0; j < size; j++) {
    const row = j * (size * n + 1);
    for (let i = 0; i < size; i++) {
      const o = (j * size + i) * 4;
      const a = px[o + 3];
      for (let c = 0; c < 3; c++) {
        raw[row + 1 + i * n + c] = Math.round(255 * (withAlpha ? (a > 0 ? px[o + c] / a : 0) : px[o + c]));
      }
      if (withAlpha) raw[row + 1 + i * n + 3] = Math.round(255 * a);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, withAlpha ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function save(file, { size, scale, background, layers }) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, png(paint({ size, scale, background, layers }), size, !background));
  console.log(`${file}  ${size} × ${size}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // The plain icon: the lens on the black of the app's header.
  save(join(ASSETS, 'icon.png'), { size: 1024, scale: 3.3, background: STAGE, layers: lensLayers(true) });
  // Android crops the icon to a circle or a rounded square, so the lens stays inside the middle 60%.
  save(join(ASSETS, 'android-icon-foreground.png'), { size: 1024, scale: 2.62, layers: lensLayers(true, true) });
  save(join(ASSETS, 'android-icon-monochrome.png'), { size: 1024, scale: 2.62, layers: silhouetteLayers() });
  // Shown on the black screen while the app opens.
  save(join(ASSETS, 'splash-icon.png'), { size: 1024, scale: 3.7, layers: lensLayers(false, true) });
  save(join(ASSETS, 'favicon.png'), { size: 64, scale: (64 / 1024) * 3.5, background: STAGE, layers: lensLayers(true) });
  // The small mark in the phone's status bar. Android wants it white on nothing.
  save(join(ASSETS, 'notification-icon.png'), { size: 96, scale: 96 / 224, layers: silhouetteLayers() });
}
