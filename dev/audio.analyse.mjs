// Renders every Lowtide sound and scene offline in a real browser and measures it.
//
//   node dev/audio.analyse.mjs                 # everything
//   node dev/audio.analyse.mjs bell sand.pat   # only scenes whose name contains one of these
//
// Starts `npx vite --port 5185 --strictPort --bypass-lock` if it isn't running, opens dev/audio.html in
// Chromium (Playwright), renders each scene with an OfflineAudioContext, and prints peak, RMS,
// loudness (K-weighted, about LUFS), DC, NaN, clipping, spectral balance and node counts.
// Spectrograms go to $AUDIO_OUT (default: ./.shots/audio) as PNG, with results.json.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require("playwright"); } catch { playwright = (await import("playwright")).default; }

const ROOT = resolve(new URL(".", import.meta.url).pathname, "..");
const OUT = process.env.AUDIO_OUT || join(ROOT, ".shots", "audio");
const URL_ = "http://127.0.0.1:5185/dev/audio.html";
const filters = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });

async function up() { try { return (await fetch(URL_)).ok; } catch { return false; } }

let vite = null;
if (!(await up())) {
  vite = spawn("npx", ["vite", "--port", "5185", "--strictPort", "--bypass-lock"], { cwd: ROOT, stdio: "ignore", detached: false });
  for (let i = 0; i < 60 && !(await up()); i++) await new Promise((r) => setTimeout(r, 500));
}

const browser = await playwright.chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.text()); });
await page.goto(URL_);
await page.waitForFunction(() => !!window.audioLab, null, { timeout: 30000 });

const names = await page.evaluate(() => window.audioLab.allScenes().map((s) => s.name));
const chosen = filters.length ? names.filter((n) => filters.some((f) => n.includes(f))) : names;

const results = [];
/** Vite reloads the page when any file changes (other work goes on in the same tree): retry then. */
async function evaluate(fn, arg) {
  for (let attempt = 0; ; attempt++) {
    try { return await page.evaluate(fn, arg); }
    catch (err) {
      if (attempt >= 3 || !/context was destroyed|navigation/i.test(String(err))) throw err;
      await page.waitForLoadState("load").catch(() => {});
      await page.waitForFunction(() => !!window.audioLab, null, { timeout: 30000 });
    }
  }
}
for (const name of chosen) {
  const r = await evaluate(async (name) => {
    const lab = window.audioLab;
    const scene = lab.allScenes().find((s) => s.name === name);
    const out = await lab.render(scene);
    const a = await lab.analyse(out.buffer);
    const png = lab.spectrogram(out.buffer, name);
    return { name, ...a, nodesPeak: out.stats.peak, nodesMax: Math.max(...out.nodes), persistent: out.stats.persistent, ms: Math.round(out.ms), png };
  }, name);
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(r.png.split(",")[1], "base64"));
  delete r.png;
  results.push(r);
  process.stdout.write(".");
}
process.stdout.write("\n");

const smoke = await evaluate(() => window.audioLab.smokeTest());
await browser.close();
if (vite) vite.kill();

const f = (v, d = 1) => (v <= -199 ? "  -inf" : v.toFixed(d).padStart(6));
console.log("name".padEnd(24), "  peak", "   rms", " loudMax", "loudMean", " phone", "  len", " centroid", " bands <150/<800/<4k/>4k", " corr", "nodes", "    ms", "    dc", "issues");
for (const r of results) {
  const issues = [];
  if (r.nan) issues.push(`NaN x${r.nan}`);
  if (r.clipped) issues.push(`clipped x${r.clipped}`);
  if (Math.abs(r.dc) > 1e-3) issues.push(`DC ${r.dc.toExponential(1)}`);
  if (r.peakDb > -1) issues.push("hot");
  console.log(
    r.name.padEnd(24), f(r.peakDb), f(r.rmsDb), f(r.loudMax).padStart(8), f(r.loudMean).padStart(8), f(r.phoneMax),
    r.length.toFixed(2).padStart(5), String(Math.round(r.centroid)).padStart(8),
    "  " + r.bands.map((b) => String(Math.round(b * 100)).padStart(3)).join(" /"),
    r.corr.toFixed(2).padStart(6), String(r.nodesMax).padStart(5), String(r.ms).padStart(6), r.dc.toExponential(0).padStart(6), issues.join(", "),
  );
}
console.log("\nwrapper smoke test:", smoke.join("; "));
if (errors.length) console.log("\npage errors/warnings:\n" + [...new Set(errors)].join("\n"));
writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 1));
console.log(`\nspectrograms and results.json in ${OUT}`);
