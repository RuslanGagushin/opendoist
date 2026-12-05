// Renders the platform icons from the full-bleed artwork in build/icon-master.png
// (1024 px, checklist at ~45% so it stays inside Android's adaptive safe zone).
// Run with Electron: npm run icons
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');

const root = path.join(__dirname, '..');
const res = path.join(root, 'android', 'app', 'src', 'main', 'res');
const art = pathToFileURL(path.join(root, 'build/icon-master.png')).href;
// The page is loaded from a file: the artwork is too large for a data: URL.
const page = path.join(os.tmpdir(), 'opendoist-icon.html');

// shape: 'tile' rounded square, 'round' circle, 'adaptive' full square for Android's own mask.
// zoom enlarges the artwork past the canvas so the checklist fills more of the smaller masks.
const jobs = [
  // Web favicon, sidebar and login logo
  { out: 'public/icon.png', size: 512, shape: 'tile', zoom: 1.5 },
  // Windows / macOS installer and window icon
  { out: 'build/icon.png', size: 512, shape: 'tile', zoom: 1.5 },
  // Desktop window and tray icon, packaged with the Electron files
  { out: 'electron/icon.png', size: 256, shape: 'tile', zoom: 1.5 },
  { out: path.join(res, 'drawable-nodpi', 'widget_ic_logo.png'), size: 144, shape: 'tile', zoom: 1.5 },
];
// Android launcher: legacy square and round icons, and the adaptive foreground (108dp canvas)
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(densities)) {
  const dir = path.join(res, `mipmap-${d}`);
  jobs.push({ out: path.join(dir, 'ic_launcher.png'), size: 48 * k, shape: 'tile', zoom: 1.5 });
  jobs.push({ out: path.join(dir, 'ic_launcher_round.png'), size: 48 * k, shape: 'round', zoom: 1.38 });
  jobs.push({ out: path.join(dir, 'ic_launcher_foreground.png'), size: 108 * k, shape: 'adaptive', zoom: 1 });
}

async function render(win, { size, shape, zoom }) {
  const radius = shape === 'round' ? '50%' : shape === 'tile' ? '22%' : '0';
  const html = `<!doctype html><html><body style="margin:0;background:transparent">
    <div style="width:${size}px;height:${size}px;border-radius:${radius};overflow:hidden;
      background:url('${art}') center / ${zoom * 100}% no-repeat"></div>
  </body></html>`;
  win.setContentSize(size, size);
  fs.writeFileSync(page, html);
  await win.loadFile(page);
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
