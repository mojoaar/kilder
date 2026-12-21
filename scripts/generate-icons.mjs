import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

// Terminal prompt mark: chevron + cursor on the fjord dark background.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#0e1620"/>
  <polyline points="146,168 250,256 146,344" fill="none" stroke="#52a6af" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="286" y="322" width="112" height="34" rx="8" fill="#52a6af"/>
</svg>
`;

await mkdir('public/icons', { recursive: true });
await mkdir('src/app', { recursive: true });
await writeFile('src/app/icon.svg', svg);

for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-icon.png', 180],
]) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(`public/icons/${name}`);
}
