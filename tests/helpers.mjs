// Test harness: runs the real GM bridge as a child process against a throwaway campaign folder,
// plays the host (HTTP) and the AI GM (outbox JSON files) around it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BRIDGE = path.join(ROOT, 'bridge', 'gm-bridge.mjs');
export const WAIT_FOR_TURN = path.join(ROOT, 'bridge', 'wait-for-turn.mjs');
// Kapsam ölçülürken (NODE_V8_COVERAGE) köprü sert öldürülmez, düzgün çıkar: yoksa kapsam verisi yazılmaz
const COVERAGE = Boolean(process.env.NODE_V8_COVERAGE);
const COVERAGE_EXIT = pathToFileURL(path.join(ROOT, 'tests', 'coverage-exit.mjs')).href;

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(fn, { timeout = 5000, interval = 40, what = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await fn();
    if (last) return last;
    await sleep(interval);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

// Minimal lobby state: same shape as campaign/public_state.json, no story content needed
export function baseState(overrides = {}) {
  return {
    campaignTitle: 'TEST',
    turnNumber: 0,
    phase: 'lobby',
    sector: { name: 'Test Sektörü', threatLevel: 1 },
    scene: { title: 'Toplanma Noktası', summary: 'Test sahnesi' },
    players: {},
    pendingRolls: [],
    feed: [],
    map: { title: 'Test Haritası', nodes: [{ id: 'a', label: 'A', status: 'current' }], edges: [] },
    codex: { npcs: [], intel: [], fallen: [] },
    ...overrides
  };
}

export function makePlayer(id, name, extra = {}) {
  return {
    id,
    name,
    archetype: 'veteran',
    hp: 12,
    maxHp: 12,
    stress: 0,
    cover: 'open',
    coverIntent: null,
    pendingUse: null,
    alive: true,
    ready: false,
    stats: { aim: 2, agi: 1, end: 1, int: 0, wil: 1 },
    statusEffects: [],
    inventory: [],
    ...extra
  };
}

export const GEAR = {
  ak47: () => ({ id: 'ak47', name: 'Yıpranmış AK-47', type: 'weapon', ammo: 24, maxAmmo: 30 }),
  m4: () => ({ id: 'm4', name: 'Eski Stok M4 Karabina', type: 'weapon', ammo: 20, maxAmmo: 30 }),
  makarov: () => ({ id: 'makarov', name: 'Makarov Tabanca', type: 'weapon', ammo: 12, maxAmmo: 16 }),
  vest: () => ({ id: 'vest', name: 'Çatlak Asayiş Yeleği', type: 'armor' }),
  fakeId: () => ({ id: 'fake_id', name: 'Sahte Asayiş Geçiş Kartı', type: 'tool' }),
  medkit: () => ({ id: 'medkit', name: 'Travma Çantası', type: 'med', uses: 2 }),
  bandage: () => ({ id: 'bandage_1', name: 'Saha Sargı Bezi', type: 'med', uses: 1 }),
  stim: () => ({ id: 'stim', name: 'Acil Ağrı Kesici', type: 'med', uses: 1 }),
  smoke: () => ({ id: 'smoke', name: 'El Yapımı Duman Bombası', type: 'tool', uses: 1 })
};

/**
 * Starts a bridge on a free port with its own temp campaign folder.
 * @param {{ state?: object, dice?: number[], hostToken?: string, inboxPacket?: object }} opts
 */
export async function startBridge({
  state = baseState(),
  dice = [],
  hostToken = `test_${Math.random().toString(36).slice(2, 12)}_${Date.now().toString(36)}`,
  inboxPacket,
  env: extraEnv = {}
} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-bridge-test-'));
  fs.writeFileSync(path.join(dir, 'public_state.json'), JSON.stringify(state, null, 2));
  fs.writeFileSync(path.join(dir, 'whispers.json'), '{}');
  if (inboxPacket) {
    const inbox = path.join(dir, 'inbox');
    fs.mkdirSync(inbox);
    fs.writeFileSync(path.join(inbox, 'turn_0_000.json'), JSON.stringify(inboxPacket));
  }
  // freePort() kapattığı portu paralel bir test dosyasının köprüsü kapabilir (EADDRINUSE).
  // O zaman yeni portla yeniden başlat; hazır sayılmak için köprünün KENDİ "HAZIR" satırını bekle,
  // yoksa /api/health o portu kapan başka köprüden cevap alabilir.
  let child;
  let output = '';
  let base;
  for (let attempt = 1; ; attempt++) {
    const port = await freePort();
    output = '';
    child = spawn(process.execPath, COVERAGE ? ['--import', COVERAGE_EXIT, BRIDGE] : [BRIDGE], {
      env: { ...process.env, PORT: String(port), YD_CAMPAIGN_DIR: dir, YD_TEST_DICE: dice.join(','), YD_HOST_TOKEN: hostToken, ...extraEnv },
      stdio: COVERAGE ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe']
    });
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    base = `http://127.0.0.1:${port}`;
    const started = await waitFor(
      () => (/KÖPRÜSÜ HAZIR/.test(output) ? 'ready' : child.exitCode !== null ? 'exited' : null),
      { timeout: 10000, what: `bridge on ${base}` }
    ).catch(() => 'timeout');
    if (started === 'ready') break;
    if (started === 'exited' && /EADDRINUSE/.test(output) && attempt < 5) continue;
    child.kill();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    throw new Error(`Bridge did not start on ${base} (${started})\n${output}`);
  }

  const b = {
    dir,
    base,
    hostToken,
    get output() { return output; },
    async rawGet(p, headers = {}) {
      const res = await fetch(base + p, { headers });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* static file */ }
      return { status: res.status, headers: res.headers, json, text };
    },
    async rawPost(p, body, headers = {}) {
      const res = await fetch(base + p, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body)
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* ignore */ }
      return { status: res.status, headers: res.headers, json, text };
    },
    async get(p) {
      const res = await fetch(base + p, { headers: { 'X-Host-Token': hostToken } });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* static file */ }
      return { status: res.status, json, text };
    },
    async post(p, body) {
      const res = await fetch(base + p, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Host-Token': hostToken },
        body: JSON.stringify(body)
      });
      return { status: res.status, json: await res.json() };
    },
    async state() {
      return (await b.get('/api/state')).json.state;
    },
    /** Köprünün diskteki tam durumu (tarayıcıya gitmeyen GM alanları dahil: writingMemory, gmBriefState). */
    diskState() {
      return JSON.parse(fs.readFileSync(path.join(dir, 'public_state.json'), 'utf8'));
    },
    files(sub) {
      const d = path.join(dir, sub);
      return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.json')).sort() : [];
    },
    // The packet the GM agent would read next
    latestInbox() {
      const files = b.files('inbox');
      if (!files.length) return null;
      return JSON.parse(fs.readFileSync(path.join(dir, 'inbox', files.at(-1)), 'utf8'));
    },
    async gmApproveProfiles(opening) {
      const profileReview = b.latestInbox().rosterSnapshot.map(({ id }) => ({ playerId: id, issues: [] }));
      return b.gmReply({ ...opening, profileReview });
    },
    /** Plays the GM: drops a reply into outbox/ and waits until the bridge has consumed it. */
    async gmReply(reply) {
      if (reply && typeof reply === 'object' && !Object.hasOwn(reply, 'requestId')) {
        let packet = b.latestInbox();
        if (!packet) {
          const started = await b.post('/api/turn', { eventType: 'gm_test_fixture' });
          if (started.status !== 200) throw new Error('Could not create a GM fixture request');
          packet = b.latestInbox();
        }
        reply = { ...reply, sessionId: packet.sessionId, requestId: packet.requestId };
      }
      const name = `reply_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.json`;
      const outbox = path.join(dir, 'outbox');
      await waitFor(() => fs.existsSync(outbox), { what: 'outbox dir' });
      const tmp = path.join(outbox, `${name}.writing`);
      fs.writeFileSync(tmp, typeof reply === 'string' ? reply : JSON.stringify(reply));
      fs.renameSync(tmp, path.join(outbox, name));
      await waitFor(() => !fs.existsSync(path.join(outbox, name)), { what: `bridge to consume ${name}` });
      return b.state();
    },
    /** Host asks the bridge to roll pendingRoll `rollId` (sends the host's current roster like app.js does). */
    async roll(rollId, playerId, players) {
      const roster = players ?? (await b.state()).players;
      return b.post('/api/turn', { eventType: 'roll_request', rollId, playerId, players: roster });
    },
    async stop() {
      const exited = new Promise((r) => (child.exitCode !== null ? r() : child.once('exit', r)));
      if (COVERAGE && child.connected) {
        child.disconnect();
        const timer = setTimeout(() => child.kill(), 3000);
        await exited;
        clearTimeout(timer);
      } else {
        child.kill();
        await exited;
      }
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  };

  child.once('exit', (code) => {
    if (code && code !== 0 && !child.killed) output += `\n[bridge exited with ${code}]`;
  });
  // Dinleme başladı ("HAZIR"); HTTP katmanının cevap verdiğini de doğrula
  await waitFor(async () => {
    try {
      return (await fetch(`${base}/api/health`)).ok;
    } catch {
      return false;
    }
  }, { what: `bridge on ${base}\n${output}` });
  return b;
}

/** Starts a bridge with these players already in a running scene (phase "playing"). */
export async function startTable(players, { dice = [], scene = {}, extra = {} } = {}) {
  const roster = Object.fromEntries(players.map((p) => [p.id, p]));
  return startBridge({
    dice,
    state: baseState({
      phase: 'playing',
      turnNumber: 1,
      players: roster,
      scene: { title: 'Çatışma', coverAvailable: 'full', ...scene },
      ...extra
    })
  });
}
