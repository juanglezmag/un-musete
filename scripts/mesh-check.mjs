// Reproduce los fallos de camara/audio con 4 navegadores reales contra el servidor local.
// Necesita: npm run build && npm i --no-save playwright-core && npx playwright-core install chromium
// node scripts/mesh-check.mjs <early|control|late|reload>
//   early:   la camara ya esta lista ANTES de entrar en la sala (retiene /join hasta tenerla) [--rounds N] [--sim-streams] [--ws] [--shot]
//   control: las 4 camaras se conceden al instante
//   late:    P4 concede la camara 6 s despues de que la malla este montada
//   reload:  control y, ya conectados, P4 recarga la pagina
//   kill:    control y, ya conectados, mueren en silencio las conexiones de P4
//   lossy:   se pierde el 25% de los mensajes de senalizacion de todos
// --sim-streams: SOLO en el navegador de prueba, replaceTrack llama antes a setStreams.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { chromium } from "playwright-core";

const REPO = process.env.REPO ?? fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.env.PORT ?? 3911);
const BASE = `http://localhost:${PORT}`;
const args = process.argv.slice(2);
const scenario = args[0] ?? "control";
const flag = (name) => args.includes(name);
const rounds = Number(args[args.indexOf("--rounds") + 1]) || 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pageInit({ hold, blockWs, simStreams, early, lossy }) {
  if (lossy) {
    const nativeFetch = window.fetch.bind(window);
    window.__lost = 0;
    window.fetch = async (url, init) => {
      if (String(init?.body ?? "").includes('"rtc:signal"') && Math.random() < 0.25) {
        window.__lost++;
        return new Promise(() => {});
      }
      return nativeFetch(url, init);
    };
  }
  if (early) {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (url, init) => {
      if (/\/join$/.test(String(url))) while (!window.__local) await new Promise((r) => setTimeout(r, 20));
      if (/\/join$/.test(String(url))) await new Promise((r) => setTimeout(r, 300));
      return nativeFetch(url, init);
    };
  }
  if (blockWs) {
    // Produccion devuelve 404 en /ws. Otra ruta hace que el servidor cierre el socket sin abrirlo.
    const NativeWs = window.WebSocket;
    window.WebSocket = class extends NativeWs {
      constructor(url) {
        super(String(url).replace(/\/ws$/, "/no-ws"));
      }
    };
  }
  const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const gate = new Promise((resolve) => (window.__grant = resolve));
  if (!hold) window.__grant();
  navigator.mediaDevices.getUserMedia = async (c) => {
    await gate;
    return (window.__local = await gum(c));
  };
  if (simStreams) {
    const replace = RTCRtpSender.prototype.replaceTrack;
    RTCRtpSender.prototype.replaceTrack = function (track) {
      if (track && window.__local) this.setStreams(window.__local);
      return replace.call(this, track);
    };
  }
  window.__pcs = [];
  const Native = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Native {
    constructor(config) {
      super(config);
      this.log = [];
      window.__pcs.push(this);
      this.addEventListener("track", (e) =>
        this.log.push(`${e.track.kind}:${e.streams.length ? "con-stream" : "SIN-stream"}`),
      );
    }
  };
}

async function inspect(page) {
  return page.evaluate(async () => {
    const tiles = [...document.querySelectorAll(".camera-zone > .camera-tile")];
    const ctx = new AudioContext();
    await ctx.resume();
    const out = [];
    await Promise.all(
      tiles.map(async (tile) => {
        const video = tile.querySelector("video");
        const audio = tile.querySelector("audio");
        const stream = audio?.srcObject ?? video?.srcObject ?? null;
        let analyser = null;
        if (stream?.getAudioTracks().length) {
          analyser = ctx.createAnalyser();
          ctx.createMediaStreamSource(stream).connect(analyser);
        }
        const t0 = video?.getVideoPlaybackQuality().totalVideoFrames ?? 0;
        let peak = 0;
        const buf = new Float32Array(2048);
        for (let i = 0; i < 100; i++) {
          await new Promise((r) => setTimeout(r, 30));
          analyser?.getFloatTimeDomainData(buf);
          if (analyser) for (const v of buf) peak = Math.max(peak, Math.abs(v));
        }
        const frames = (video?.getVideoPlaybackQuality().totalVideoFrames ?? 0) - t0;
        out.push({
          name: tile.querySelector("strong").textContent,
          tracks: stream ? stream.getTracks().map((t) => t.kind).sort().join("+") : "-",
          sees: frames > 0,
          hears: peak > 0.01,
          pill: tile.querySelector(".link-pill, .tag-status")?.textContent ?? "",
        });
      }),
    );
    await ctx.close();
    const pcs = [];
    for (const pc of window.__pcs) {
      const recv = {};
      if (pc.connectionState !== "closed")
        for (const s of (await pc.getStats()).values())
          if (s.type === "inbound-rtp") recv[s.kind] = (recv[s.kind] ?? 0) + s.bytesReceived;
      pcs.push({ state: pc.connectionState, sig: pc.signalingState, recv, log: pc.log });
    }
    return { tiles: out, pcs };
  });
}

async function round(browser, n) {
  const { roomCode } = await (await fetch(`${BASE}/api/rooms`, { method: "POST" })).json();
  const players = [];
  for (let i = 1; i <= 4; i++) {
    const name = `P${i}`;
    const context = await browser.newContext({ viewport: { width: 420, height: 860 } });
    await context.addInitScript(pageInit, {
      hold: scenario === "late" && i === 4,
      blockWs: !flag("--ws"),
      simStreams: flag("--sim-streams"),
      early: scenario === "early",
      lossy: scenario === "lossy",
    });
    await context.addInitScript((v) => localStorage.setItem("mus:name", v), name);
    const page = await context.newPage();
    const player = { name, context, page, id: null, errors: [] };
    page.on("pageerror", (e) => player.errors.push(e.message));
    page.on("response", async (r) => {
      if (!/\/(state|join)$/.test(r.url())) return;
      const body = await r.json().catch(() => null);
      player.id = body?.state?.myPlayerId ?? player.id;
    });
    await page.goto(`${BASE}/room/${roomCode}`);
    await page.locator(".lobby-screen").waitFor({ timeout: 15000 });
    players.push(player);
  }
  const start = players[0].page.getByRole("button", { name: "Empezar partida" });
  await start.waitFor({ timeout: 15000 });
  await start.click();
  for (const p of players) await p.page.locator(".camera-zone").waitFor({ timeout: 15000 });
  await sleep(6000);
  if (scenario === "late") await players[3].page.evaluate(() => window.__grant());
  if (scenario === "reload") await players[3].page.reload();
  if (scenario === "kill") await players[3].page.evaluate(() => window.__pcs.forEach((pc) => pc.close()));
  if (!["early", "control"].includes(scenario)) await sleep((Number(args[args.indexOf("--wait") + 1]) || 15) * 1000);

  const reports = await Promise.all(players.map((p) => inspect(p.page)));
  const rows = [];
  players.forEach((viewer, i) => {
    for (const t of reports[i].tiles) {
      const other = players.find((p) => p.name === t.name);
      const role = viewer.id && other?.id ? (other.id < viewer.id ? "menor" : "mayor") : "?";
      rows.push({
        ronda: n, mira: viewer.name, a: t.name, "id de a": role, pistas: t.tracks,
        "se ve": t.sees ? "si" : "NO", "se oye": t.hears ? "si" : "NO", aviso: t.pill,
      });
    }
  });
  console.table(rows);
  if (scenario === "lossy") console.log("mensajes perdidos:", await Promise.all(players.map((p) => p.page.evaluate(() => window.__lost))));
  if (flag("--detail"))
    players.forEach((p, i) => reports[i].pcs.forEach((pc) => console.log(p.name, JSON.stringify(pc))));
  for (const p of players) if (p.errors.length) console.log(p.name, "errores:", p.errors);
  if (flag("--shot")) await players[0].page.screenshot({ path: `${os.tmpdir()}/mesh-${scenario}.png` });
  for (const p of players) await p.context.close();
  return rows;
}

const server = spawn("node", ["apps/server/dist/index.js"], {
  cwd: REPO, env: { ...process.env, PORT: String(PORT) }, stdio: "inherit",
});
const browser = await chromium.launch({
  channel: "chromium", headless: true,
  args: [
    "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required", "--disable-features=WebRtcHideLocalIpsWithMdns",
  ],
});
try {
  await sleep(800);
  const all = [];
  for (let n = 1; n <= rounds; n++) all.push(...(await round(browser, n)));
  const p4 = all.filter((r) => r.a === "P4" || r.mira === "P4");
  const rest = all.filter((r) => !p4.includes(r));
  const sum = (label, rows) =>
    console.log(`${label}: ${rows.length} recuadros, ${rows.filter((r) => r["se ve"] === "NO").length} sin imagen, ${rows.filter((r) => r["se oye"] === "NO").length} sin sonido`);
  console.log(`\n== ${args.join(" ")}`);
  sum("otros mirando a P4", all.filter((r) => r.a === "P4"));
  sum("P4 mirando a otros", all.filter((r) => r.mira === "P4"));
  sum("resto", rest);
  if (all.some((r) => r["se ve"] === "NO" || r["se oye"] === "NO")) process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
