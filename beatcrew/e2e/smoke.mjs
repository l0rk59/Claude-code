// End-to-end check of the built app in Chromium: generates beats in every
// style, renders audio and checks it, exercises the main views, and takes
// screenshots (docs/screenshots). Usage: npm run build && node e2e/smoke.mjs
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', 'dist');
const shots = join(here, '..', 'docs', 'screenshots');
const quick = process.argv.includes('--quick');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const raw = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const path = raw === '/' ? '/index.html' : raw;
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;
await mkdir(shots, { recursive: true });

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const failures = [];
const report = {};
const check = (ok, msg) => {
  if (!ok) failures.push(msg);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`);
};

async function open(ctxOpts) {
  const context = await browser.newContext(ctxOpts);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(url);
  await page.waitForSelector('.app');
  return { context, page, errors };
}

const waitIdle = (page, timeout = 120000) =>
  page.waitForFunction(() => !window.__beatcrew.useStore.getState().busy, null, { timeout, polling: 200 });

/** Renders a pattern of the open project and returns audio stats. */
const audioStats = (page, mode = 'pattern') =>
  page.evaluate(async (m) => {
    const bc = window.__beatcrew;
    const st = bc.useStore.getState();
    const a = await bc.renderProject(st.project, { mode: m, patternId: st.project.patterns[0].id, loops: 1, sampleRate: 22050, tail: 0.2, toStep: m === 'song' ? 256 : undefined });
    let peak = 0, sum = 0, n = 0, nan = 0;
    for (const ch of a.channels) for (let i = 0; i < ch.length; i++) {
      const v = ch[i];
      if (!Number.isFinite(v)) { nan++; continue; }
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
      n++;
    }
    return { peak, rms: Math.sqrt(sum / Math.max(1, n)), nan, seconds: a.channels[0].length / a.sampleRate };
  }, mode);

// ---------------------------------------------------------------- desktop
{
  const { context, page, errors } = await open({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.screenshot({ path: join(shots, 'desktop-0-accueil.png') });

  // a trap beat through the UI, local agents
  await page.click('button.genre:has-text("Trap")');
  await page.click('button.chip:has-text("Sombre")');
  await page.click('button:has-text("Lancer l’équipe")');
  await page.waitForFunction(() => window.__beatcrew.useStore.getState().busy, null, { timeout: 5000 }).catch(() => {});
  await waitIdle(page);
  const info = await page.evaluate(() => {
    const s = window.__beatcrew.useStore.getState();
    const p = s.project;
    return {
      name: p.name,
      tracks: p.tracks.length,
      notes: p.patterns.reduce((a, pt) => a + Object.values(pt.notes).reduce((b, n) => b + n.length, 0), 0),
      sections: p.sections.length,
      log: s.log.length,
      done: s.log.some((e) => e.agent === 'producer' && e.kind === 'done'),
      errors: s.log.filter((e) => e.kind === 'error').map((e) => e.text),
    };
  });
  report.trap = info;
  check(info.done && info.tracks >= 6 && info.notes > 50, `trap beat generated through the UI (${info.tracks} tracks, ${info.notes} notes, ${info.sections} sections)`);

  // a reference track: the beat just made, exported to a WAV, imported as a reference
  {
    const b64 = await page.evaluate(async () => {
      const bc = window.__beatcrew;
      const a = await bc.renderProject(bc.useStore.getState().project, { mode: 'song', sampleRate: 22050, tail: 0.5, toStep: 16 * 24 });
      const n = a.channels[0].length;
      const buf = new ArrayBuffer(44 + n * 4);
      const v = new DataView(buf);
      const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
      v.setUint32(24, 22050, true); v.setUint32(28, 22050 * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
      let o = 44;
      for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) { const x = Math.max(-1, Math.min(1, a.channels[Math.min(c, a.channels.length - 1)][i])); v.setInt16(o, x < 0 ? x * 32768 : x * 32767, true); o += 2; }
      const bytes = new Uint8Array(buf);
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(s);
    });
    const { writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const refFile = join(tmpdir(), 'reference-e2e.wav');
    await writeFile(refFile, Buffer.from(b64, 'base64'));
    const bpm = await page.evaluate(() => window.__beatcrew.useStore.getState().project.bpm);
    await page.setInputFiles('input[type=file][accept*="audio"]', refFile);
    await page.waitForSelector('.refcard', { timeout: 60000 });
    const summary = await page.locator('.refcard p.tiny').first().innerText();
    const heard = Number(/(\d+) BPM/.exec(summary)?.[1] ?? 0);
    check(Math.abs(heard - bpm) <= 2 || Math.abs(heard * 2 - bpm) <= 3 || Math.abs(heard - bpm * 2) <= 3, `reference analysed on the device (${summary}; beat at ${bpm} BPM)`);
    await page.locator('.refcard').scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(shots, 'desktop-1b-reference.png') });
    await page.click('button:has-text("Lancer l’équipe")');
    await page.waitForFunction(() => window.__beatcrew.useStore.getState().busy, null, { timeout: 5000 }).catch(() => {});
    await waitIdle(page);
    const followed = await page.evaluate(() => {
      const s = window.__beatcrew.useStore.getState();
      return { log: s.log.some((e) => /Morceau de référence/.test(e.text)), ref: !!s.project.crew?.reference, bpm: s.project.bpm };
    });
    report.reference = { summary, ...followed };
    check(followed.log && followed.ref, `the crew followed the reference (beat at ${followed.bpm} BPM)`);
    await page.click('.refcard button:has-text("Retirer")');
  }
  check(info.errors.length === 0, `no agent error (${info.errors.join(' | ')})`);
  await page.waitForTimeout(1500);
  const playing = await page.evaluate(() => ({ playing: window.__beatcrew.engine.playing, pos: window.__beatcrew.engine.position(), state: window.__beatcrew.engine.ctx?.state }));
  report.playback = playing;
  check(playing.playing && playing.pos > 0, `playback runs (position ${playing.pos.toFixed?.(2)}, context ${playing.state})`);
  await page.screenshot({ path: join(shots, 'desktop-1-agents.png') });

  const stats = await audioStats(page);
  report.trapAudio = stats;
  check(stats.nan === 0 && stats.peak > 0.05 && stats.peak <= 1.01, `trap audio renders (peak ${stats.peak.toFixed(3)}, rms ${stats.rms.toFixed(3)})`);

  // a revision in plain French
  await page.fill('.chatbar textarea', 'refais la batterie avec plus de rolls');
  await page.click('.chatbar button');
  await waitIdle(page);
  const rev = await page.evaluate(() => window.__beatcrew.useStore.getState().log.slice(-1)[0]?.text ?? '');
  check(/Fait/.test(rev), `revision applied (${rev})`);

  for (const [view, file] of [['Séquenceur', 'desktop-2-sequenceur'], ['Piano roll', 'desktop-3-pianoroll'], ['Pads', 'desktop-4-pads'], ['Sampler', 'desktop-5-sampler'], ['Mixeur', 'desktop-6-mixeur'], ['Morceau', 'desktop-7-morceau'], ['Projet', 'desktop-8-projet'], ['Réglages', 'desktop-9-reglages']]) {
    await page.click(`.nav button:has-text("${view}")`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shots, `${file}.png`) });
  }

  // the digger presses and chops a record from the sampler view
  await page.click('.nav button:has-text("Sampler")');
  await page.selectOption('select[aria-label="Style du disque"]', 'soul');
  await page.click('button:has-text("Digger")');
  await page.waitForFunction(() => window.__beatcrew.samples.list().some((s) => s.source === 'digger'), null, { timeout: 60000 });
  await page.waitForTimeout(500);
  const dug = await page.evaluate(() => window.__beatcrew.samples.list().find((s) => s.source === 'digger'));
  check(!!dug && dug.duration > 5, `digger pressed a record (${dug?.name}, ${dug?.duration?.toFixed(1)} s)`);
  await page.screenshot({ path: join(shots, 'desktop-5-sampler-disque.png') });
  await page.click('button:has-text("Créer + flipper les chops")');
  const chopsTrack = await page.evaluate(() => window.__beatcrew.useStore.getState().project.tracks.some((t) => t.role === 'chops'));
  check(chopsTrack, 'chops track created from the record');

  // sequencer step toggling
  await page.click('.nav button:has-text("Séquenceur")');
  const before = await page.evaluate(() => {
    const s = window.__beatcrew.useStore.getState();
    const t = s.project.tracks.find((x) => x.kind === 'drum');
    return s.project.patterns.find((p) => p.id === s.patternId).notes[t.id].length;
  });
  await page.locator('.seq-row').first().locator('button.step').nth(1).click();
  const after = await page.evaluate(() => {
    const s = window.__beatcrew.useStore.getState();
    const t = s.project.tracks.find((x) => x.kind === 'drum');
    return s.project.patterns.find((p) => p.id === s.patternId).notes[t.id].length;
  });
  check(after !== before, `step toggled in the sequencer (${before} → ${after})`);
  await page.keyboard.press('Control+z');
  const undone = await page.evaluate(() => {
    const s = window.__beatcrew.useStore.getState();
    const t = s.project.tracks.find((x) => x.kind === 'drum');
    return s.project.patterns.find((p) => p.id === s.patternId).notes[t.id].length;
  });
  check(undone === before, 'undo restores the step');

  // every style, local crew, with sampling where it belongs
  const genres = await page.evaluate(() => ['trap', 'drill', 'boombap', 'lofi', 'rnb', 'afrobeats', 'amapiano', 'afrotrap', 'reggaeton', 'house', 'ukg', 'dnb', 'jerseyclub', 'phonk', 'rage']);
  for (const g of quick ? genres.slice(0, 3) : genres) {
    const t0 = Date.now();
    await page.evaluate((genre) => window.__beatcrew.generateBeat({ genre, mood: '', structure: 'song', sampling: ['boombap', 'lofi'].includes(genre) ? 'on' : 'auto', energy: 0.6, complexity: 0.6, seed: 1234 }, false), g);
    await waitIdle(page);
    const ms = Date.now() - t0;
    const s = await audioStats(page);
    const meta = await page.evaluate(() => {
      const st = window.__beatcrew.useStore.getState();
      return { tracks: st.project.tracks.length, bpm: st.project.bpm, key: st.project.key, errors: st.log.filter((e) => e.kind === 'error').length, chops: st.project.tracks.some((t) => t.role === 'chops') };
    });
    report[`genre_${g}`] = { ms, ...s, ...meta };
    check(s.nan === 0 && s.peak > 0.05 && meta.errors === 0, `${g}: ${meta.tracks} pistes, ${meta.bpm} BPM, ${meta.chops ? 'avec sample, ' : ''}crête ${s.peak.toFixed(2)}, ${ms} ms`);
  }
  const song = await audioStats(page, 'song');
  check(song.nan === 0 && song.peak > 0.02, `song mode renders (${song.seconds.toFixed(1)} s, peak ${song.peak.toFixed(2)})`);

  check(errors.length === 0, `no console errors on desktop (${errors.slice(0, 3).join(' | ')})`);
  await context.close();
}

// ---------------------------------------------------------------- mobile
{
  const { context, page, errors } = await open({ ...devices['Pixel 7'] });
  await page.click('button.genre:has-text("Drill")');
  await page.click('button:has-text("Lancer l’équipe")');
  await page.waitForFunction(() => window.__beatcrew.useStore.getState().busy, null, { timeout: 5000 }).catch(() => {});
  await waitIdle(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, 'mobile-1-agents.png') });
  await page.evaluate(() => document.querySelector('.feed')?.scrollIntoView());
  await page.screenshot({ path: join(shots, 'mobile-2-studio.png') });
  for (const [view, file] of [['Séquenceur', 'mobile-3-sequenceur'], ['Piano roll', 'mobile-4-pianoroll'], ['Pads', 'mobile-5-pads'], ['Mixeur', 'mobile-6-mixeur']]) {
    await page.click(`.nav button:has-text("${view}")`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shots, `${file}.png`) });
  }
  check(errors.length === 0, `no console errors on mobile (${errors.slice(0, 3).join(' | ')})`);
  await context.close();
}

await browser.close();
server.close();
console.log(JSON.stringify(report, null, 1));
if (failures.length) {
  console.log(`\n${failures.length} échec(s)`);
  process.exit(1);
}
console.log('\nTout est bon.');
