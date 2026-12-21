import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

// RSS signal waves on the fjord dark background (option 03-rss-waves).
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#0e1620"/>
  <circle cx="160" cy="352" r="44" fill="#52a6af"/>
  <path d="M160 232 a120 120 0 0 1 120 120" fill="none" stroke="#dbe3ea" stroke-width="44" stroke-linecap="round"/>
  <path d="M160 136 a216 216 0 0 1 216 216" fill="none" stroke="#52a6af" stroke-width="44" stroke-linecap="round"/>
  <path d="M160 64 a288 288 0 0 1 288 288" fill="none" stroke="#52a6af" stroke-width="44" stroke-linecap="round" opacity=".55"/>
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
