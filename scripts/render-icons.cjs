// Renders the app icon SVGs to every PNG the platforms need.
// Run with Electron (it has a browser to draw SVG):  npm run icons
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');

const jobs = [
  // Windows / macOS installer and window icon
  { svg: 'public/icon.svg', out: 'build/icon.png', size: 512 },
  // Desktop window and tray icon, packaged with the Electron files
  { svg: 'public/icon.svg', out: 'electron/icon.png', size: 256 },
];
// Android launcher: legacy square and round icons, and the adaptive foreground (108dp canvas)
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(densities)) {
  const dir = path.join(res, `mipmap-${d}`);
  jobs.push({ svg: 'public/icon.svg', out: path.join(dir, 'ic_launcher.png'), size: 48 * k });
  jobs.push({ svg: 'build/icon-round.svg', out: path.join(dir, 'ic_launcher_round.png'), size: 48 * k });
  jobs.push({ svg: 'build/icon-foreground.svg', out: path.join(dir, 'ic_launcher_foreground.png'), size: 108 * k });
}

async function render(win, svgFile, size) {
  let svg = fs.readFileSync(path.join(root, svgFile), 'utf8');
  svg = svg.replace('<svg ', `<svg width="${size}" height="${size}" `);
  win.setContentSize(size, size);
  await win.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent;overflow:hidden">${svg}</body></html>`));
  await new Promise((r) => setTimeout(r, 150));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
  return img.resize({ width: size, height: size, quality: 'best' }).toPNG();
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  for (const j of jobs) {
    const out = path.isAbsolute(j.out) ? j.out : path.join(root, j.out);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, await render(win, j.svg, j.size));
    console.log(path.relative(root, out), j.size);
  }
  app.quit();
});
