// Generates the PWA icons (192/512/maskable + apple-touch + favicon) from the
// brand mark by rasterizing an inline SVG in a headless browser.
// Run: pnpm --filter @prime/web exec node scripts/gen-icons.mjs
/* global Image, document */ // the page.evaluate callback runs in the browser
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// playwright lives in @prime/e2e (not @prime/web deps) — reach it via the
// workspace so this script stays dependency-free for the web package.
import { firefox } from '../../../e2e/node_modules/@playwright/test/index.mjs';

const ACCENT = '#4F46E5';

// Brand mark (matches the logo-mark in the design assets / AppShell).
const MARK = `
  <rect x="3" y="3" width="18" height="18" rx="5" fill="${ACCENT}"/>
  <circle cx="12" cy="12" r="6.5" fill="none" stroke="#FFFFFF" stroke-width="1.8"/>
  <path d="M12 7.8V12l3 1.8" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
`;

function markSvg(size) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${MARK}</svg>`;
}

/** Full-bleed accent background with the mark scaled about the center. */
function paddedSvg(size, scale) {
  const t = `translate(12 12) scale(${scale}) translate(-12 -12)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><rect width="24" height="24" fill="${ACCENT}"/><g transform="${t}">${MARK}</g></svg>`;
}

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');
await mkdir(outDir, { recursive: true });

const browser = await firefox.launch();
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 640 } });

  async function renderPng(svg, size) {
    const dataUrl = await page.evaluate(
      async ({ svg, size }) => {
        const img = new Image();
        const src = `data:image/svg+xml;base64,${btoa(svg)}`;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
          img.src = src;
        });
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, size, size);
        return canvas.toDataURL('image/png');
      },
      { svg, size },
    );
    return Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  }

  const targets = [
    ['icon-192.png', markSvg(192), 192],
    ['icon-512.png', markSvg(512), 512],
    ['icon-maskable-192.png', paddedSvg(192, 0.64), 192],
    ['icon-maskable-512.png', paddedSvg(512, 0.64), 512],
    ['apple-touch-icon.png', paddedSvg(180, 0.8), 180],
  ];

  for (const [name, svg, size] of targets) {
    const png = await renderPng(svg, size);
    await writeFile(path.join(outDir, name), png);
    console.log(`wrote ${name} (${png.length} bytes)`);
  }
} finally {
  await browser.close();
}

// Favicon: the plain mark as an SVG file.
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${MARK}</svg>\n`;
await writeFile(path.join(outDir, 'favicon.svg'), favicon);
console.log('wrote favicon.svg');
