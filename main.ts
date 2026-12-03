// The World in One Day — Thursday 3 December 2026
// A program that draws a one-page newspaper front page summing up the
// world's news of 3 December 2026 and writes it to entry.png.
// Node 22, standard library only. No network, no dependencies, fully
// deterministic: two runs produce byte-identical PNGs.
//
// Layout (1024 x 1024):
//   masthead + dateline, hero story (Kyiv), a 3 x 2 grid of panels
//   (Hormuz, Nepal, Israel / Gaza, Venezuela, China), footer strip.
// Everything is drawn in code: a hand-built 5x7 bitmap font and a
// hand-rolled PNG encoder (zlib deflate + CRC32, written by hand).

import { deflateSync } from "node:zlib";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------- canvas

const W = 1024;
const H = 1024;

type RGB = [number, number, number];

const PAPER: RGB = [244, 239, 221];
const INK: RGB = [18, 18, 18];
const RED: RGB = [176, 30, 30];
const BLUE: RGB = [30, 58, 110];
const ORANGE: RGB = [214, 110, 20];
const GOLD: RGB = [196, 148, 28];

const buf = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) {
  buf[i * 3] = PAPER[0];
  buf[i * 3 + 1] = PAPER[1];
  buf[i * 3 + 2] = PAPER[2];
}

function px(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const o = (y * W + x) * 3;
  buf[o] = c[0];
  buf[o + 1] = c[1];
  buf[o + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) px(i, j, c);
  }
}

function hline(x: number, y: number, w: number, c: RGB, t = 1): void {
  rect(x, y, w, t, c);
}

function vline(x: number, y: number, h: number, c: RGB, t = 1): void {
  rect(x, y, t, h, c);
}

function box(x: number, y: number, w: number, h: number, c: RGB, t = 2): void {
  hline(x, y, w, c, t);
  hline(x, y + h - t, w, c, t);
  vline(x, y, h, c, t);
  vline(x + w - t, y, h, c, t);
}

// Simple DDA line, used for the starburst and rain.
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let s = 0; s <= steps; s++) {
    px(Math.round(x0 + (dx * s) / steps), Math.round(y0 + (dy * s) / steps), c);
  }
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    px(Math.round(cx + r * Math.cos(rad)), Math.round(cy + r * Math.sin(rad)), c);
  }
}

// ------------------------------------------------------------------- font
// Hand-built 5x7 bitmap font. Each glyph is 7 rows of 5 bits, "1" on.

const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  ";": ["00000", "01100", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "00000", "00000", "00000", "01100", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "@": ["01110", "10001", "10111", "10101", "10110", "10000", "01110"],
  _: ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
  "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
  "<": ["00010", "00100", "01000", "10000", "01000", "00100", "00010"],
  ">": ["01000", "00100", "00010", "00001", "00010", "00100", "01000"],
  "^": ["00100", "01010", "10001", "00000", "00000", "00000", "00000"],
  "~": ["00000", "00000", "01101", "10110", "00000", "00000", "00000"],
  "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
  "\\": ["10000", "01000", "01000", "00100", "00010", "00010", "00001"],
};

function glyphOf(ch: string): string[] {
  const up = ch.toUpperCase();
  if (up === "\u2019" || up === "\u2018") return GLYPHS["'"];
  if (up === "\u2014" || up === "\u2013") return GLYPHS["-"];
  return GLYPHS[up] ?? GLYPHS["?"];
}

function textWidth(text: string, scale: number): number {
  if (text.length === 0) return 0;
  return text.length * 6 * scale - scale;
}

function drawText(text: string, x: number, y: number, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of text) {
    const g = glyphOf(ch);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (g[row][col] === "1") {
          rect(cx + col * scale, y + row * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}

function drawCentered(text: string, y: number, scale: number, c: RGB): void {
  drawText(text, Math.round((W - textWidth(text, scale)) / 2), y, scale, c);
}

// Greedy word wrap: returns lines that fit inside maxPx at the scale.
function wrap(text: string, maxPx: number, scale: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur === "" ? w : cur + " " + w;
    if (textWidth(trial, scale) <= maxPx) {
      cur = trial;
    } else {
      if (cur !== "") lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

function drawBlock(
  text: string,
  x: number,
  y: number,
  maxPx: number,
  scale: number,
  c: RGB,
  lineH: number,
): number {
  const lines = wrap(text, maxPx, scale);
  lines.forEach((ln, i) => drawText(ln, x, y + i * lineH, scale, c));
  return y + lines.length * lineH;
}

// ------------------------------------------------------------- illustrations

// Explosion starburst with a small building beside it (hero, Kyiv).
function drawBlast(x: number, y: number, r: number): void {
  // Building: red roof, cream walls, three blue windows, dark door.
  rect(x, y + 34, 96, 10, RED);
  rect(x, y + 44, 96, 52, [232, 226, 205]);
  box(x, y + 44, 96, 52, INK, 2);
  rect(x + 10, y + 54, 18, 16, BLUE);
  rect(x + 39, y + 54, 18, 16, BLUE);
  rect(x + 68, y + 54, 18, 16, BLUE);
  rect(x + 42, y + 74, 12, 22, INK);
  // Starburst over the roof's right corner.
  const cx = x + 108;
  const cy = y + 26;
  for (let a = 0; a < 360; a += 15) {
    const rad = (a * Math.PI) / 180;
    const len = a % 30 === 0 ? r + 14 : r;
    line(cx, cy, Math.round(cx + len * Math.cos(rad)), Math.round(cy + len * Math.sin(rad)), ORANGE);
  }
  circle(cx, cy, 12, RED);
  circle(cx, cy, 6, GOLD);
}

// Tanker on waves (Hormuz).
function drawTanker(x: number, y: number): void {
  rect(x + 8, y + 6, 14, 14, RED); // container stack
  rect(x + 24, y + 12, 14, 8, ORANGE);
  rect(x, y + 22, 76, 18, INK); // hull
  rect(x + 58, y + 8, 12, 14, [240, 240, 235]); // bridge
  for (let w = 0; w < 3; w++) {
    const wy = y + 46 + w * 7;
    for (let i = 0; i < 76; i += 8) {
      const dip = Math.round(2 * Math.sin((i + w * 5) / 6));
      px(x + i, wy + dip, BLUE);
      px(x + i + 1, wy + dip, BLUE);
    }
  }
}

// Three wavy flood lines (Nepal).
function drawWaves(x: number, y: number): void {
  for (let row = 0; row < 3; row++) {
    const wy = y + row * 16;
    for (let i = 0; i < 84; i++) {
      const dip = Math.round(3 * Math.sin(i / 7 + row));
      px(x + i, wy + dip, BLUE);
      px(x + i, wy + dip + 1, BLUE);
    }
  }
}

// Ballot box with a red tick (Israel, Venezuela).
function drawBallot(x: number, y: number): void {
  rect(x, y + 18, 56, 40, [232, 226, 205]);
  box(x, y + 18, 56, 40, INK, 2);
  rect(x + 20, y + 12, 16, 8, INK); // slot
  line(x + 12, y + 34, x + 24, y + 50, RED);
  line(x + 24, y + 50, x + 46, y + 22, RED);
  // A small paper slip above the slot.
  rect(x + 34, y, 20, 14, [255, 255, 255]);
  box(x + 34, y, 20, 14, INK, 1);
}

// Tent under rain (Gaza): three short diagonal rain strokes above the apex.
function drawTent(x: number, y: number): void {
  line(x + 12, y + 2, x + 8, y + 12, BLUE);
  line(x + 26, y + 2, x + 22, y + 12, BLUE);
  line(x + 40, y + 2, x + 36, y + 12, BLUE);
  line(x + 4, y + 52, x + 34, y + 8, BLUE);
  line(x + 64, y + 52, x + 34, y + 8, BLUE);
  hline(x + 2, y + 52, 64, BLUE, 2);
  line(x + 34, y + 52, x + 34, y + 20, INK);
  line(x + 34, y + 20, x + 22, y + 52, INK);
  line(x + 34, y + 20, x + 46, y + 52, INK);
}

// Globe with meridians (China / Kim).
function drawGlobe(x: number, y: number, r: number): void {
  const cx = x + r;
  const cy = y + r;
  circle(cx, cy, r, BLUE);
  circle(cx, cy, r - 3, BLUE);
  for (let k = -2; k <= 2; k++) {
    const rx = Math.abs(k) === 2 ? 4 : r - 4;
    for (let a = 0; a < 360; a += 3) {
      const rad = (a * Math.PI) / 180;
      px(Math.round(cx + rx * Math.cos(rad) * 0.45), Math.round(cy + r * Math.sin(rad)), BLUE);
    }
  }
  hline(cx - r, cy, r * 2, BLUE);
}

// ------------------------------------------------------------------ panels

interface Panel {
  kicker: string;
  kickerColor: RGB;
  head: string[];
  body: string;
  art: "tanker" | "waves" | "ballot" | "tent" | "globe";
}

const PANELS: Panel[] = [
  {
    kicker: "STRAIT OF HORMUZ",
    kickerColor: RED,
    head: ["TANKER HITS", "SEA MINE"],
    body: "AN OIL TANKER EXPLODES AND BURNS AFTER HITTING A MINE LEAVING THE STRAIT. IRAN SAYS IT TOOK THE SOUTHERN ROUTE.",
    art: "tanker",
  },
  {
    kicker: "NEPAL - AUGUST FLOODS",
    kickerColor: BLUE,
    head: ["4,000 DEAD", "IN NEPAL"],
    body: "NEARLY 4,000 PEOPLE MISSING SINCE THE AUGUST FLOODS ARE DECLARED DEAD. THE TOLL IS NOW 5,366.",
    art: "waves",
  },
  {
    kicker: "ISRAEL - COALITION",
    kickerColor: BLUE,
    head: ["EISENKOT", "GAINS GROUND"],
    body: "THE PM-ELECT MOVES CLOSER TO UNSEATING NETANYAHU AS ALLIES BREAK RANKS OVER A COALITION RELYING ON ARAB PARTIES.",
    art: "ballot",
  },
  {
    kicker: "GAZA - WINTER STORMS",
    kickerColor: RED,
    head: ["STORMS FLOOD", "GAZA TENTS"],
    body: "STORMS FLOOD 20,000 TENTS; 500 US TROOPS MAY DEPLOY IN 60 DAYS.",
    art: "tent",
  },
  {
    kicker: "VENEZUELA - EXILE ENDS",
    kickerColor: BLUE,
    head: ["GONZALEZ", "COMES HOME"],
    body: "OPPOSITION LEADER EDMUNDO GONZALEZ RETURNS FROM EXILE AFTER TWO YEARS.",
    art: "ballot",
  },
  {
    kicker: "CHINA - BEIJING",
    kickerColor: RED,
    head: ["KIM ENDS", "CHINA VISIT"],
    body: "KIM JONG UN WRAPS UP HIS FIRST STATE VISIT TO CHINA AFTER TWO DAYS OF TALKS.",
    art: "globe",
  },
];

function drawPanel(p: Panel, x: number, y: number, w: number, h: number): void {
  box(x, y, w, h, INK, 2);
  drawText(p.kicker, x + 14, y + 12, 1, p.kickerColor);
  p.head.forEach((ln, i) => drawText(ln, x + 14, y + 32 + i * 20, 2, INK));
  drawBlock(p.body, x + 14, y + 80, w - 28, 1, INK, 12);
  // Illustration sits bottom-right, clear of the body text.
  const ax = x + w - 96;
  const ay = y + h - 78;
  if (p.art === "tanker") drawTanker(ax, ay);
  else if (p.art === "waves") drawWaves(ax + 4, ay + 12);
  else if (p.art === "ballot") drawBallot(ax + 14, ay + 6);
  else if (p.art === "tent") drawTent(ax + 10, ay + 8);
  else drawGlobe(ax + 22, ay + 6, 28);
}

// -------------------------------------------------------------------- page

// Outer frame.
box(16, 16, 992, 992, INK, 3);

// Masthead.
drawCentered("THE WORLD IN ONE DAY", 40, 5, INK);
hline(32, 92, 960, RED, 3);
drawCentered("THURSDAY, 3 DECEMBER 2026", 106, 3, RED);
hline(32, 140, 960, INK, 2);

// Hero: Kyiv.
const HX = 32;
const HY = 152;
const HW = 960;
const HH = 252;
box(HX, HY, HW, HH, INK, 2);
drawText("UKRAINE - KYIV, OBOLON DISTRICT", HX + 16, HY + 14, 2, RED);
drawText("MISSILE HITS KYIV MALL", HX + 16, HY + 44, 4, INK);
drawText("4 KILLED IN MORNING STRIKE", HX + 16, HY + 80, 4, INK);
drawBlast(HX + 16, HY + 150, 30);
drawBlock(
  "A RUSSIAN MISSILE HIT A SHOPPING CENTRE IN KYIV'S OBOLON DISTRICT, KILLING AT LEAST FOUR. 25 DIED ACROSS UKRAINE.",
  HX + 200,
  HY + 148,
  HW - 216,
  2,
  INK,
  22,
);

// Grid of six panels.
const PW = 309;
const PH = 240;
const GAP = 16;
const GX = [32, 32 + PW + GAP, 32 + 2 * (PW + GAP)];
const GY = [420, 676];
PANELS.forEach((p, i) => {
  drawPanel(p, GX[i % 3], GY[Math.floor(i / 3)], PW, PH);
});

// Footer strip.
hline(32, 932, 960, INK, 2);
drawBlock(
  "ALSO: DENMARK-FRANCE SIGN NUCLEAR PACT - NOBEL PEACE CHAIR OUSTED - NVIDIA CHIEF TO FACE SENATE - NOVEMBER HEAT RECORD - INDIA EXPANDS PARLIAMENT - UK TO BAN RANSOM PAYMENTS - BAD BUNNY TOPS SPOTIFY",
  32,
  944,
  960,
  1,
  INK,
  12,
);
drawText(
  "SOURCES: AP, REUTERS - THE WORLD IN ONE DAY, THURSDAY 3 DECEMBER 2026",
  32,
  984,
  1,
  INK,
);

// ------------------------------------------------------------- PNG encoder

function crc32(data: Buffer): number {
  let table = crc32.table;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    crc32.table = table;
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = table[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
crc32.table = null as unknown as Int32Array;

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(buf.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------- output

const outDir =
  process.env.MAKEFUN_OUTPUT_DIR ??
  (existsSync("/output") ? "/output" : ".");
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, "entry.png");
writeFileSync(outPath, encodePng());
console.log(`wrote ${outPath}`);
