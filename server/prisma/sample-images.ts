/**
 * Generates clearly-fake placeholder driver's license images (PNG) for development seed data.
 * Pure Node – no image libraries needed.
 */
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

type RGB = [number, number, number];

class Canvas {
  readonly px: Buffer;
  constructor(
    readonly w: number,
    readonly h: number,
    bg: RGB,
  ) {
    this.px = Buffer.alloc(w * h * 4);
    this.rect(0, 0, w, h, bg);
  }
  set(x: number, y: number, [r, g, b]: RGB) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.px[i] = r;
    this.px[i + 1] = g;
    this.px[i + 2] = b;
    this.px[i + 3] = 255;
  }
  rect(x: number, y: number, w: number, h: number, c: RGB) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
  }
  circle(cx: number, cy: number, r: number, c: RGB) {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) this.set(cx + i, cy + j, c);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB) {
    for (let j = -ry; j <= ry; j++)
      for (let i = -rx; i <= rx; i++) if ((i * i) / (rx * rx) + (j * j) / (ry * ry) <= 1) this.set(cx + i, cy + j, c);
  }
  /** Rounded-corner mask: paint the outside of the card with the page colour. */
  roundCorners(r: number, outside: RGB) {
    for (let y = 0; y < r; y++)
      for (let x = 0; x < r; x++) {
        const d = (r - x) ** 2 + (r - y) ** 2;
        if (d > r * r) {
          this.set(x, y, outside);
          this.set(this.w - 1 - x, y, outside);
          this.set(x, this.h - 1 - y, outside);
          this.set(this.w - 1 - x, this.h - 1 - y, outside);
        }
      }
  }
  png(): Buffer {
    const raw = Buffer.alloc((this.w * 4 + 1) * this.h);
    for (let y = 0; y < this.h; y++) {
      raw[y * (this.w * 4 + 1)] = 0;
      this.px.copy(raw, y * (this.w * 4 + 1) + 1, y * this.w * 4, (y + 1) * this.w * 4);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0);
    ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  }
}

const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const SKIN: RGB[] = [
  [241, 200, 170],
  [224, 172, 135],
  [198, 134, 98],
  [141, 85, 54],
];
const HAIR: RGB[] = [
  [40, 30, 25],
  [92, 64, 41],
  [160, 120, 70],
  [20, 20, 20],
];

export function licenseFront(seed: number): Buffer {
  const r = rng(seed);
  const W = 480,
    H = 300;
  const c = new Canvas(W, H, [233, 240, 250]);
  // subtle guilloche-ish stripes
  for (let y = 0; y < H; y += 6) c.rect(0, y, W, 1, [222, 232, 246]);
  c.rect(0, 0, W, 46, [27, 47, 99]); // header
  c.rect(16, 16, 150, 14, [255, 255, 255]); // "DRIVER LICENSE" bar
  c.rect(W - 80, 14, 60, 18, [214, 64, 64]); // "SAMPLE" tag
  // photo
  c.rect(20, 64, 132, 164, [205, 214, 228]);
  const skin = SKIN[Math.floor(r() * SKIN.length)];
  const hair = HAIR[Math.floor(r() * HAIR.length)];
  c.ellipse(86, 220, 56, 40, [52, 73, 120]); // shoulders
  c.rect(76, 160, 20, 30, skin); // neck
  c.ellipse(86, 130, 34, 42, skin); // face
  c.ellipse(86, 98, 36, 18, hair); // hair
  c.circle(73, 128, 3, [40, 40, 40]);
  c.circle(99, 128, 3, [40, 40, 40]);
  c.rect(78, 152, 16, 3, [170, 90, 90]);
  // text lines
  const lines = [70, 98, 126, 154, 182, 210];
  for (const y of lines) {
    c.rect(172, y, 60, 7, [120, 134, 160]); // label
    c.rect(172, y + 11, 120 + Math.floor(r() * 150), 9, [36, 48, 72]); // value
  }
  // signature squiggle
  for (let x = 0; x < 120; x++) c.rect(24 + x, 258 + Math.round(Math.sin(x / 7 + seed) * 5), 2, 2, [30, 60, 140]);
  // small ghost photo
  c.ellipse(W - 60, H - 70, 26, 32, [208, 218, 234]);
  c.roundCorners(14, [255, 255, 255]);
  return c.png();
}

export function licenseBack(seed: number): Buffer {
  const r = rng(seed * 7 + 3);
  const W = 480,
    H = 300;
  const c = new Canvas(W, H, [244, 246, 250]);
  c.rect(0, 24, W, 40, [60, 60, 66]); // magnetic stripe
  for (let i = 0; i < 4; i++) c.rect(24, 84 + i * 18, 200 + Math.floor(r() * 180), 8, [140, 150, 168]);
  // PDF417-style barcode
  let x = 24;
  while (x < W - 24) {
    const w = 1 + Math.floor(r() * 4);
    if (r() > 0.45) c.rect(x, 170, w, 100, [20, 20, 24]);
    x += w;
  }
  c.roundCorners(14, [255, 255, 255]);
  return c.png();
}
