import sharp from "sharp";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "public", "icons");
mkdirSync(out, { recursive: true });

// "מסלול" — a route: a winding path with milestone nodes, one of them lit.
function appSvg(size, { padded = false } = {}) {
  const r = size * 0.22;
  const pad = padded ? size * 0.14 : 0; // maskable safe zone
  const s = size - pad * 2;
  const w = s * 0.075;
  return `
<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8b7bff"/>
      <stop offset="0.55" stop-color="#6a58f0"/>
      <stop offset="1" stop-color="#22d3ee"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="${size}" height="${size}" rx="${padded ? 0 : r}" fill="url(#bg)"/>
  <g transform="translate(${pad},${pad})">
    <path
      d="M ${s * 0.26} ${s * 0.79}
         C ${s * 0.26} ${s * 0.58}, ${s * 0.74} ${s * 0.62}, ${s * 0.74} ${s * 0.42}
         C ${s * 0.74} ${s * 0.29}, ${s * 0.6} ${s * 0.24}, ${s * 0.46} ${s * 0.24}"
      fill="none"
      stroke="rgba(255,255,255,0.92)"
      stroke-width="${w}"
      stroke-linecap="round"/>
    <circle cx="${s * 0.26}" cy="${s * 0.79}" r="${s * 0.075}" fill="#fff"/>
    <circle cx="${s * 0.46}" cy="${s * 0.24}" r="${s * 0.105}" fill="#fff"/>
    <circle cx="${s * 0.46}" cy="${s * 0.24}" r="${s * 0.045}" fill="#6a58f0"/>
  </g>
</svg>`;
}

// Monochrome badge (Android renders alpha only).
const badgeSvg = `
<svg width="96" height="96" viewBox="0 0 96 96" xmlns="http://www.w3.org/2000/svg">
  <path d="M28 74 C28 54, 68 58, 68 40 C68 28, 58 24, 46 24"
    fill="none" stroke="#000" stroke-width="8" stroke-linecap="round"/>
  <circle cx="28" cy="74" r="7" fill="#000"/>
  <circle cx="46" cy="24" r="9" fill="#000"/>
</svg>`;

writeFileSync(join(out, "icon.svg"), appSvg(512).trim());

const jobs = [
  { name: "icon-192.png", svg: appSvg(192), size: 192 },
  { name: "icon-512.png", svg: appSvg(512), size: 512 },
  { name: "maskable-512.png", svg: appSvg(512, { padded: true }), size: 512 },
  { name: "apple-touch-icon.png", svg: appSvg(180), size: 180 },
  { name: "badge.png", svg: badgeSvg, size: 96 },
  { name: "favicon-32.png", svg: appSvg(32), size: 32 },
];

for (const j of jobs) {
  await sharp(Buffer.from(j.svg)).resize(j.size, j.size).png().toFile(join(out, j.name));
  console.log("wrote", j.name);
}
console.log("icons done");
