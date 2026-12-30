// Solid bands make stretching, center crops and letterboxing distinguishable.
const fs = require('node:fs');
const path = require('node:path');
const { crc32, deflateSync } = require('node:zlib');
const folder = process.argv[2];
fs.mkdirSync(folder, { recursive: true });
function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(name, data = Buffer.alloc(0)) {
  const bytes = Buffer.concat([Buffer.from(name), data]);
  return Buffer.concat([number(data.length), bytes, number(crc32(bytes))]);
}
for (const [name, w, h] of [['tea', 80, 40], ['portrait', 40, 80]]) {
  const raw = Buffer.alloc(h * (1 + 3 * w));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = w > h ? x : y;
      raw[y * (1 + 3 * w) + 1 + x * 3 + (t >= 20 && t < 60 ? 1 : 0)] = 255;
    }
  }
  fs.writeFileSync(path.join(folder, name + '.png'), Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(w), number(h), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw)), chunk('IEND')
  ]));
}
