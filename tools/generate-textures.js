'use strict';

/*
 * Generates the three textures used by the Control Task:
 *   textures/diffuse.png   — brick wall colour,
 *   textures/specular.png  — shininess mask (glazed bricks shine, mortar does not),
 *   textures/normal.png    — tangent-space normal map computed from a height map.
 *
 * All three are 512×512 (power of two → REPEAT wrapping and mipmaps work in
 * WebGL 1) and tile seamlessly. No dependencies: PNG is written with zlib.
 *
 *   node tools/generate-textures.js
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 512;
const ROWS = 4;                 // brick rows per tile
const BRICKS_PER_ROW = 2;
const MORTAR = 7;               // half-width of the mortar joint, px
const BEVEL = 10;               // width of the rounded brick edge, px
const NORMAL_STRENGTH = 3.0;

/* ---------- tileable value noise ---------- */

function hash(x, y, seed) {
    let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t) { return t * t * (3 - 2 * t); }

// Value noise with period `cells` cells over the texture, so it tiles.
function noise(x, y, cells, seed) {
    const fx = x / SIZE * cells, fy = y / SIZE * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = smooth(fx - x0), ty = smooth(fy - y0);
    const w = (v) => ((v % cells) + cells) % cells;
    const a = hash(w(x0), w(y0), seed), b = hash(w(x0 + 1), w(y0), seed);
    const c = hash(w(x0), w(y0 + 1), seed), d = hash(w(x0 + 1), w(y0 + 1), seed);
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

function fbm(x, y, seed) {
    return 0.5 * noise(x, y, 8, seed) + 0.3 * noise(x, y, 32, seed + 1) + 0.2 * noise(x, y, 128, seed + 2);
}

/* ---------- brick layout ---------- */

const rowH = SIZE / ROWS;
const brickW = SIZE / BRICKS_PER_ROW;

// Returns { id, edge } — brick id and distance (px) to the nearest joint centre line.
function brickAt(x, y) {
    const row = Math.floor(y / rowH);
    const shift = (row % 2) * brickW / 2;
    const xs = ((x + shift) % SIZE + SIZE) % SIZE;
    const col = Math.floor(xs / brickW);
    const dy = Math.min(y - row * rowH, (row + 1) * rowH - y);
    const dx = Math.min(xs - col * brickW, (col + 1) * brickW - xs);
    return { id: row * BRICKS_PER_ROW + col, edge: Math.min(dx, dy) };
}

/* ---------- maps ---------- */

const height = new Float32Array(SIZE * SIZE);
const diffuse = Buffer.alloc(SIZE * SIZE * 3);
const specular = Buffer.alloc(SIZE * SIZE * 3);
const normal = Buffer.alloc(SIZE * SIZE * 3);

for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const { id, edge } = brickAt(x, y);
        const n = fbm(x, y, 7);

        // Height: mortar 0, brick 1, smooth bevel in between, plus surface roughness.
        const t = Math.min(1, Math.max(0, (edge - MORTAR) / BEVEL));
        const isBrick = edge > MORTAR;
        height[i] = smooth(t) + (isBrick ? 0.25 : 0.1) * (n - 0.5);

        // Diffuse colour: each brick gets its own tint.
        let r, g, b;
        if (isBrick) {
            const tint = 0.75 + 0.35 * hash(id, 3, 11);
            const glazed = hash(id, 5, 13) > 0.6;
            const base = glazed ? [120, 60, 40] : [165, 70, 45];
            const k = tint * (0.8 + 0.4 * n);
            [r, g, b] = base.map(c => c * k);
        } else {
            const k = 0.7 + 0.5 * n;
            [r, g, b] = [150 * k, 145 * k, 135 * k];
        }
        diffuse[i * 3 + 0] = Math.min(255, r);
        diffuse[i * 3 + 1] = Math.min(255, g);
        diffuse[i * 3 + 2] = Math.min(255, b);

        // Specular mask: glazed bricks are shiny, plain bricks a little, mortar not at all.
        let s = 0;
        if (isBrick) {
            const glazed = hash(id, 5, 13) > 0.6;
            s = (glazed ? 0.95 : 0.3) * (0.7 + 0.3 * n) * smooth(t);
        }
        specular.fill(Math.round(255 * s), i * 3, i * 3 + 3);
    }
}

// Normal map from the height map (central differences, wrapped → tileable).
// Tangent space: +X along s (texture u), +Y along t (texture v), +Z out of the surface.
const H = (x, y) => height[(((y + SIZE) % SIZE) * SIZE) + ((x + SIZE) % SIZE)];
for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
        const dx = (H(x + 1, y) - H(x - 1, y)) * 0.5 * NORMAL_STRENGTH;
        const dy = (H(x, y + 1) - H(x, y - 1)) * 0.5 * NORMAL_STRENGTH;
        let nx = -dx, ny = -dy, nz = 1;
        const l = Math.hypot(nx, ny, nz);
        nx /= l; ny /= l; nz /= l;
        const i = (y * SIZE + x) * 3;
        normal[i + 0] = Math.round((nx * 0.5 + 0.5) * 255);
        normal[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        normal[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    }
}

/* ---------- PNG writer (RGB, 8 bit) ---------- */

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
}

// Image rows are written top to bottom; WebGL samples t = 0 at the first row
// (no UNPACK_FLIP_Y), so the tangent-space +Y (t) matches the height derivative above.
function writePng(file, rgb) {
    const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE);
    for (let y = 0; y < SIZE; y++) {
        raw[y * (SIZE * 3 + 1)] = 0;   // filter: none
        rgb.copy(raw, y * (SIZE * 3 + 1) + 1, y * SIZE * 3, (y + 1) * SIZE * 3);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(SIZE, 0);
    ihdr.writeUInt32BE(SIZE, 4);
    ihdr[8] = 8;    // bit depth
    ihdr[9] = 2;    // colour type: RGB
    const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0))
    ]);
    fs.writeFileSync(file, png);
    console.log(`${file}  ${png.length} bytes`);
}

const outDir = path.join(__dirname, '..', 'textures');
fs.mkdirSync(outDir, { recursive: true });
writePng(path.join(outDir, 'diffuse.png'), diffuse);
writePng(path.join(outDir, 'specular.png'), specular);
writePng(path.join(outDir, 'normal.png'), normal);
