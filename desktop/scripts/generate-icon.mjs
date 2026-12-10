import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import pngToIco from 'png-to-ico';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = path.resolve(__dirname, '../assets');
const extIconsDir = path.resolve(__dirname, '../../extension/public/icons');

const logoSvgPath = path.join(assetsDir, 'logo.svg');
const traySvgPath = path.join(assetsDir, 'logo-tray.svg');

fs.mkdirSync(assetsDir, { recursive: true });
fs.mkdirSync(extIconsDir, { recursive: true });

const logoSvg = fs.readFileSync(logoSvgPath, 'utf8');
const traySvg = fs.readFileSync(traySvgPath, 'utf8');

function renderSvgToPng(svg, size) {
  const resvg = new Resvg(svg, {
    fitTo: {
      mode: 'width',
      value: size,
    },
  });
  return Buffer.from(resvg.render().asPng());
}

async function main() {
  // 1. Desktop tray icon (32x32 from simplified bold tray SVG for sharp high-DPI scaling)
  const trayPng32 = renderSvgToPng(traySvg, 32);
  const trayIconPath = path.join(assetsDir, 'tray-icon.png');
  fs.writeFileSync(trayIconPath, trayPng32);

  // 2. Desktop app icons (multi-size .ico + 256x256 .png)
  const icoSizes = [16, 32, 48, 64, 128, 256];
  const pngBySize = new Map();
  for (const size of icoSizes) {
    // Use simplified tray master at 16px so small taskbar/titlebar icons remain crisp
    const sourceSvg = size <= 16 ? traySvg : logoSvg;
    pngBySize.set(size, renderSvgToPng(sourceSvg, size));
  }

  const appIconPngPath = path.join(assetsDir, 'app-icon.png');
  fs.writeFileSync(appIconPngPath, pngBySize.get(256));

  const icoBuffer = await pngToIco(icoSizes.map((s) => pngBySize.get(s)));
  const appIconIcoPath = path.join(assetsDir, 'app-icon.ico');
  fs.writeFileSync(appIconIcoPath, icoBuffer);

  // 3. Browser extension icons (16px simplified, 32/48/128px full logo)
  const extSizes = [16, 32, 48, 128];
  for (const size of extSizes) {
    const outPath = path.join(extIconsDir, `icon-${size}.png`);
    fs.writeFileSync(outPath, pngBySize.get(size));
  }

  console.log(
    `Generated icons: ${trayIconPath}, ${appIconIcoPath}, ${appIconPngPath}, and extension icons (${extSizes.join('/')})`
  );
}

main().catch((err) => {
  console.error('Failed to generate icons:', err);
  process.exit(1);
});
