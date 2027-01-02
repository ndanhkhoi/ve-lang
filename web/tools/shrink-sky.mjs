// Halves a Radiance sky (.hdr) without changing its light: node tools/shrink-sky.mjs IN.hdr OUT.hdr   (ffmpeg gets the brightness wrong)
import { readFileSync, writeFileSync } from 'node:fs';

/** The picture as linear red, green, blue. */
function read(file) {
  const data = readFileSync(file);
  const head = data.indexOf('\n\n') + 2;
  const line = data.indexOf('\n', head);
  const [, height, wide] = /-Y (\d+) \+X (\d+)/.exec(data.toString('latin1', head, line)).map(Number);
  const light = new Float32Array(wide * height * 3);
  let at = line + 1;
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(wide * 4);
    if (data[at] !== 2 || data[at + 1] !== 2) throw new Error('only run-length packed rows are understood');
    at += 4;
    for (let part = 0; part < 4; part++) for (let x = 0; x < wide;) {
      const count = data[at++];
      if (count > 128) { row.fill(data[at++], part * wide + x, part * wide + x + count - 128); x += count - 128; }
      else { row.set(data.subarray(at, at + count), part * wide + x); at += count; x += count; }
    }
    for (let x = 0; x < wide; x++) { const scale = row[wide * 3 + x] ? 2 ** (row[wide * 3 + x] - 136) : 0; for (let c = 0; c < 3; c++) light[(y * wide + x) * 3 + c] = row[wide * c + x] * scale; }
  }
  return { wide, height, light };
}

function write(file, { wide, height, light }) {
  const out = [Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${wide}\n`)];
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(wide * 4);
    for (let x = 0; x < wide; x++) {
      const rgb = light.subarray((y * wide + x) * 3, (y * wide + x) * 3 + 3);
      const most = Math.max(...rgb);
      if (most < 1e-32) continue;
      const power = Math.floor(Math.log2(most)) + 1;
      for (let c = 0; c < 3; c++) row[wide * c + x] = Math.min(255, rgb[c] * 2 ** (8 - power));
      row[wide * 3 + x] = power + 128;
    }
    const packed = [2, 2, wide >> 8, wide & 255];
    for (let part = 0; part < 4; part++) for (let x = 0; x < wide;) {
      const one = row.subarray(part * wide, (part + 1) * wide);
      let run = 1;
      while (x + run < wide && run < 127 && one[x + run] === one[x]) run++;
      if (run > 2) { packed.push(128 + run, one[x]); x += run; continue; }
      const from = x;
      while (x < wide && x - from < 128 && !(one[x] === one[x + 1] && one[x] === one[x + 2])) x++;
      packed.push(x - from, ...one.subarray(from, x));
    }
    out.push(Buffer.from(packed));
  }
  writeFileSync(file, Buffer.concat(out));
}

const mean = ({ light }) => [0, 1, 2].map((c) => { let sum = 0; for (let i = c; i < light.length; i += 3) sum += light[i]; return +((sum / light.length) * 3).toFixed(4); });
const [, , from, to] = process.argv;
const big = read(from);
const small = { wide: big.wide / 2, height: big.height / 2, light: new Float32Array(big.light.length / 4) };
for (let y = 0; y < small.height; y++) for (let x = 0; x < small.wide; x++) for (let c = 0; c < 3; c++) {
  const at = (dx, dy) => big.light[((y * 2 + dy) * big.wide + x * 2 + dx) * 3 + c];
  small.light[(y * small.wide + x) * 3 + c] = (at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4;
}
write(to, small);
console.log('mean light', mean(big), '->', mean(read(to)));
