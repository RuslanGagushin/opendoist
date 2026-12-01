// Renders the platform icons from the transparent mark in public/icon.png.
// Run with Electron: npm run icons
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');
const mark = fs.readFileSync(path.join(root, 'public/icon.png')).toString('base64');

const jobs = [
  // Windows / macOS installer and window icon
  { out: 'build/icon.png', size: 512, shape: 'tile' },
  // Desktop window and tray icon, packaged with the Electron files
  { out: 'electron/icon.png', size: 256, shape: 'tile' },
  { out: path.join(res, 'drawable-nodpi', 'widget_ic_logo.png'), size: 144 },
];
// Android launcher: legacy square and round icons, and the adaptive foreground (108dp canvas)
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(densities)) {
  const dir = path.join(res, `mipmap-${d}`);
  jobs.push({ out: path.join(dir, 'ic_launcher.png'), size: 48 * k, shape: 'tile' });
  jobs.push({ out: path.join(dir, 'ic_launcher_round.png'), size: 48 * k, shape: 'round' });
  jobs.push({ out: path.join(dir, 'ic_launcher_foreground.png'), size: 108 * k, shape: 'adaptive' });
}

async function render(win, { size, shape }) {
  const background = shape === 'tile' || shape === 'round' ? '#fff' : 'transparent';
  const radius = shape === 'round' ? '50%' : '22%';
  // A 58dp source canvas keeps the visible mark within the adaptive icon's 66dp safe zone.
  const markSize = shape === 'adaptive' ? `${100 * 58 / 108}%` : shape ? '86%' : '100%';
  const html = `<!doctype html><html><body style="margin:0">
    <div style="width:${size}px;height:${size}px;display:grid;place-items:center;
      background:${background};border-radius:${radius}">
      <img style="display:block;width:${markSize}" src="data:image/png;base64,${mark}" alt="">
    </div>
  </body></html>`;
  win.setContentSize(size, size);
  await win.loadURL('data:text/html,' + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 150));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: size, height: size });
  return img.resize({ width: size, height: size, quality: 'best' }).toPNG();
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, useContentSize: true, webPreferences: { offscreen: true } });
  for (const j of jobs) {
    const out = path.isAbsolute(j.out) ? j.out : path.join(root, j.out);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, await render(win, j));
    console.log(path.relative(root, out), j.size);
  }
  app.quit();
});
