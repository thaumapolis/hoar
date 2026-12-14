/**
 * tools/capture-card.mjs -- paint the showcase card, docs/card.png.
 *
 * The front page builds each card at 2:1 (thaumapolis.github.io
 * tools/make_thumbs.py: THUMB_ASPECT). A centre crop of the 1280x800 page
 * screenshot lands on the middle of the ice and drops the HUD, so capture the
 * canvas itself at 2:1: no chrome, nothing to hide.
 *
 * The card must show frost in mid-growth -- enough coverage that the crystalline
 * web reads at card size, but not a saturated white pane, which is the failure
 * mode for this project (an almost-frozen screenshot is a white rectangle).
 * Coverage is therefore driven to a target band by clicking the app's own seed
 * control and reading the app's own readout, not by sleeping: the same
 * precondition pattern that made the breath test machine-independent.
 *
 *   node tools/capture-card.mjs
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = process.env.PLAYWRIGHT_ENTRY;
if (!entry) {
  process.stderr.write('PLAYWRIGHT_ENTRY is not set. Run under `nix develop`.\n');
  process.exit(1);
}
const { firefox } = await import(entry);

// Two numbers, and they mean different things.
//
// CARD_W/CARD_H are the *page*: the desktop window the app is asked to lay out, so
// the simulation runs at its desktop resolution. The grid is capped at 1200 cells
// by a frame-rate budget (`MAX_GRID_CELLS` and the 1200 clamp in `src/app.js`), so
// a page wider than that buys nothing but resampling -- and this file used to shoot
// at 2800 CSS px, stretching a 1200-cell field 2.3x and handing the cutter a
// picture to crush back down, resampling the same crystals twice.
//
// CARD_CLIP is the *photograph*: the region of that page the card shows, as
// fractions of it. The front page draws a card ~581 CSS px wide, so a whole frame
// puts ~1200 crystals across 581 CSS px -- five pixels each, which is texture, not
// frost. Shooting half the width at deviceScaleFactor 2 puts each crystal near two
// device px of real structure: the card is a close-up, framed by this file rather
// than magnified by somebody else's crop, and the supersample is honest because
// every pixel in it was rasterised.
//
// The window sits left of centre against the frame's own growth gradient -- chains
// and open glass on the left, merged florets at the right -- so the card holds both
// states of the field at once. Priced 2026-12-14: this card encodes to 48,726 B
// against the wall's 56,000 budget, where the whole frame at the same sharpness
// cost 98,760 B.
const CARD_W = 1162;
const CARD_H = CARD_W / 2;
const CARD_DPR = 2;
const CARD_CLIP = { x: 0.32, y: 0.28, width: 0.5, height: 0.5 };
// Coverage band the card is shot in. Below ~42% the frame is sparse dots and the
// crystalline web never forms; above ~70% the florets have merged into one sheet
// and the left-to-right growth gradient -- the story this picture tells -- goes.
// The window is deliberately 28 points wide because one click on the app's own
// seed control moves coverage 7-10 points, so a tighter band would fail on
// overshoot rather than on the picture being wrong.
const TARGET_MIN = 42;
const TARGET_MAX = 70;

const b = await firefox.launch();
const ctx = await b.newContext({
  viewport: { width: CARD_W, height: CARD_H },
  deviceScaleFactor: CARD_DPR,
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });

// Grow frost by nucleating through the exposed simulation API, then hide the page
// furniture. Hiding first would make the seed button unclickable (it lives in the
// footer), which is how the first version of this script hung for 30s per click.
let cover = 0;
for (let i = 0; i < 60; i++) {
  cover = await page.evaluate(() => parseFloat(document.getElementById('frost').textContent));
  if (cover >= TARGET_MIN) break;
  // The app's own control, so the pose is reachable by a visitor, not only by a
  // harness with privileged access to the simulation.
  await page.locator('#seed').click();
  await page.waitForTimeout(250);
}
if (cover < TARGET_MIN) throw new Error('could not reach target coverage: ' + cover);
if (cover > TARGET_MAX) throw new Error('coverage overshot the band: ' + cover + '% > ' + TARGET_MAX + '%');

await page.addStyleTag({ content: 'header, footer, #hud, #note { display: none !important; }' });

// Report the pose so a surprising card can be explained rather than guessed at.
const pose = await page.evaluate(() => {
  const c = document.getElementById('c');
  return { frost: document.getElementById('frost').textContent, grid: c.width + 'x' + c.height };
});
const clip = {
  x: CARD_W * CARD_CLIP.x,
  y: CARD_H * CARD_CLIP.y,
  width: CARD_W * CARD_CLIP.width,
  height: CARD_H * CARD_CLIP.height,
};
console.log('card pose:', JSON.stringify(pose), 'page', CARD_W + 'x' + CARD_H, 'clip', JSON.stringify(clip));
if (errors.length) throw new Error('page errors during capture: ' + errors.join(' | '));

mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
await page.screenshot({ path: path.join(ROOT, 'docs', 'card.png'), clip });
await b.close();
console.log('wrote docs/card.png');
