// The pictures Lowtide shows of itself, taken from the running game:
//   public/toki/cover.jpg and shot-*.jpg (Toki's page), public/picks/*.jpg (the hut's own castles).
//
//   npx vite --port 5240 &   then   node dev/pictures.mjs [url] [out dir] [name …]
//
// Needs Playwright (PLAYWRIGHT=<folder that has it>, or installed here) and a while: high quality at double size.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";

const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)("playwright");
const [url = "http://127.0.0.1:5240/", out = "public", ...only] = process.argv.slice(2);

const POST = "lowtide.sim.setSea({level:-0.3,rate:10});sea(60);lowtide.sim.sendWave(1);";
// name: size, beach, castle, time of day, camera (yaw, pitch in degrees, distance, x, z), what else happens
const SHOTS = {
  "toki/cover": { size: [1200, 900], beach: "dunes", castle: "cover", tod: null, cam: [0.5, 13.5, 14.6, 1.5, 0.75], js: POST + "sea(96)", sign: true },
  "toki/shot-title": { size: [1280, 800], ui: "title" },
  "toki/shot-tide": { size: [1280, 800], ui: "tide", beach: "dunes", castle: "classic_keep", cam: [0.32, 21, 11.5, 0, -0.6], at: 33 },
  "toki/shot-coral": { size: [1280, 800], ui: "build", beach: "coral", castle: "coral_palace", cam: [0.7, 19, 13.5, 0, -0.6] },
  "toki/shot-night": { size: [1280, 800], beach: "moonlit", castle: "lantern_fort", tod: null, cam: [0.75, 18, 12.5, 0, -0.8] },
  "picks/classic_keep": { castle: "classic_keep", cam: [0.7, 21, 12.5, 0, -1.1] },
  "picks/coral_palace": { castle: "coral_palace", cam: [0.6, 21, 13, 0, -0.9] },
  "picks/harbour_town": { castle: "harbour_town", cam: [0.2, 24, 14, -0.5, -1] },
  "picks/lantern_fort": { castle: "lantern_fort", cam: [0.7, 20, 13, 0, -0.9] },
  "picks/pyramid_field": { castle: "pyramid_field", tod: 0.86, cam: [5.75, 21, 12, 0, -1.3] },
  "picks/river_fort": { castle: "river_fort", cam: [0.7, 22, 14, 0.3, -0.8] },
  "picks/spire_garden": { castle: "spire_garden", cam: [5.65, 21, 13.2, 0.2, -1.1] },
  "picks/turtle_garden": { castle: "turtle_garden", cam: [0.2, 27, 14.5, 0, -0.9] },
};

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

/** The game, ready, with its own loop held still. */
async function open(size, dpr) {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: dpr, locale: "en-GB" });
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log("PAGE", e.message));
  await p.goto(url, { waitUntil: "commit" });
  await p.waitForFunction("window.lowtide && !document.querySelector('#splash:not(.is-gone)')", null, { timeout: 120000 });
  return p;
}

async function stage(p, s) {
  await p.evaluate(async (s) => {
    const L = window.lowtide, { pickById } = await import("/src/game/picks.ts"), { createBuilder } = await import("/src/game/builder.ts");
    const up = L.game.update.bind(L.game); L.game.update = () => {};
    const build = async () => {
      if (s.castle === "cover") (await import("/dev/cover-castle.ts")).coverCastle(createBuilder(L.sim)); else pickById(s.castle).build(createBuilder(L.sim));
      L.sim.settle(0.6);
    };
    const pick = s.castle === "cover" ? null : pickById(s.castle), beach = s.beach ?? pick.beach;
    window.sea = (n) => { for (let i = 0; i < n; i++) L.sim.step(1 / 60); };
    if (s.ui) {
      L.game.state.profile.owned = [...new Set([...L.game.state.profile.owned, "beach:" + beach])];
      L.game.act.startTide(beach);
      const go = (t) => { for (let i = 0; i < t * 60; i++) up(1 / 60); };
      go(0.5); await build();
      // The castle counts as the player's own once the game has looked at the sand again.
      const { undo, redo } = L.sim; L.sim.undo = () => true; L.sim.redo = () => true; L.game.act.undo(); L.game.act.redo(); L.sim.undo = undo; L.sim.redo = redo;
      go(0.5); document.querySelector(".fc__ok")?.click(); go(0.5);
      if (s.ui === "tide") { L.game.act.ringBell(); go(s.at); } else go(14);
    } else {
      document.getElementById("ui").style.display = "none";
      L.sim.reset(beach); L.renderer.setBeach(beach); L.renderer.setTimeOfDay(s.tod !== undefined ? s.tod : pick.timeOfDay);
      await build();
      L.renderer.setCameraMode("photo"); L.renderer.setCursor({ kind: "none" }); L.renderer.setInput(false);
      L.sim.setSea({ level: -0.42, rate: 10, swell: 0.35, period: 6 }); window.sea(180);
    }
    if (s.js) (0, eval)(s.js);
    const rig = L.renderer.__debug.rig, [y, pi, d, x, z] = s.cam;
    L.renderer.setQuality("high"); L.renderer.__debug.setScale(1);
    const place = () => { rig.yaw = rig.tYaw = y; rig.pitch = rig.tPitch = pi * Math.PI / 180; rig.dist = rig.tDist = d; rig.focus.set(x, 0, z); rig.tFocus.set(x, 0, z); };
    const draw = L.renderer.frame.bind(L.renderer); L.renderer.frame = (...a) => { place(); draw(...a); };
  }, s);
  await p.waitForTimeout(6000);
}

/** The painted sign from the title, cut out on nothing. */
async function sign() {
  const p = await open([1300, 900], 2);
  await p.waitForTimeout(2500);
  await p.evaluate(() => {
    const st = document.createElement("style");
    st.textContent = `*{animation:none!important;transition:none!important}html,body,#app,#ui{background:none!important}canvas{visibility:hidden!important}
      #ui *{visibility:hidden}.title__sign,.title__sign *{visibility:visible!important}.logo-sub-hang,.logo-sub-hang *{visibility:hidden!important}
      .title__logo-hang>.hang__ropes,.title__logo-hang>.hang__ropes *,.title__logo-hang>.eye{visibility:hidden!important}.title__sign{left:120px!important;top:150px!important;transform:none!important;width:760px!important}.logo{font-size:128px!important}`;
    document.head.append(st);
  });
  await p.waitForTimeout(300);
  const png = await p.screenshot({ omitBackground: true, clip: { x: 0, y: 40, width: 1000, height: 460 } });
  await p.context().close();
  return png;
}

/** Down to its final size, with whatever lies on top, as a JPEG. */
async function save(png, size, file, over = "", quality = 88) {
  const c = await browser.newContext({ viewport: { width: size[0], height: size[1] } }), p = await c.newPage();
  await p.setContent(`<style>*{margin:0}body{overflow:hidden;position:relative}img{position:absolute;display:block}</style><img src="data:image/png;base64,${png.toString("base64")}" style="width:${size[0]}px;height:${size[1]}px">${over}`);
  await p.waitForTimeout(300);
  mkdirSync(dirname(file), { recursive: true });
  await p.screenshot({ path: file, type: "jpeg", quality });
  await c.close();
}

for (const [name, s] of Object.entries(SHOTS)) {
  if (only.length && !only.some((o) => name.includes(o))) continue;
  const size = s.size ?? [640, 480], p = await open(size, 2);
  if (s.ui === "title") { await p.evaluate(() => { window.lowtide.renderer.setQuality("high"); window.lowtide.renderer.__debug.setScale(1); }); await p.waitForTimeout(9000); } else await stage(p, s);
  const png = await p.screenshot({ timeout: 300000 });
  await p.context().close();
  const over = s.sign ? `<img src="data:image/png;base64,${(await sign()).toString("base64")}" style="left:-66px;top:-62px;width:860px;transform:rotate(-2.5deg)">` : "";
  await save(png, size, join(out, `${name}.jpg`), over, size[0] > 700 ? 88 : 84);
  console.log(name);
}
await browser.close();
