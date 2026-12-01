// Decode NASA's Milky Way EXR with three's EXRLoader and write tone-mapped raw RGB bytes.
import fs from 'fs';
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
const buf = fs.readFileSync(process.argv[2]);
const ex = new EXRLoader().setDataType(THREE.FloatType).parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const { width: W, height: H, data } = ex, ch = data.length / (W * H);
console.log(W, H, ch);
const lum = []; for (let i = 0; i < W * H; i += 97) lum.push(data[i * ch] + data[i * ch + 1] + data[i * ch + 2]);
lum.sort((a, b) => a - b); const black = lum[lum.length >> 1] / 3 * 0.9; const p = lum[Math.floor(lum.length * 0.997)] / 3 - black; console.log('p99.7', p, 'median', lum[lum.length >> 1] / 3);
const out = Buffer.alloc(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const s = ((H - 1 - y) * W + x) * ch, d = (y * W + x) * 3;   // EXRLoader rows are bottom-up
  for (let k = 0; k < 3; k++) { const v = Math.max(0, data[s + k] - black); out[d + k] = Math.round(255 * Math.pow(1 - Math.exp(-v / p * 2.4), 1 / 1.45)); }
}
fs.writeFileSync(process.argv[3], out); fs.writeFileSync(process.argv[3] + '.dim', `${W} ${H}`);
