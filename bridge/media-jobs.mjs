// Görsel Ajanı iş kuyruğu: GM görseli kendisi üretmek yerine `mediaRequests` yazar, köprü bunları
// campaign/media_jobs/ içine iş dosyası olarak koyar. Ayrı bir Antigravity ajanı (Görsel Ajanı)
// wait-for-media-job.mjs ile işi alır, görseli üretip campaign/media/ içine kaydeder ve
// media-job.mjs done ile teslim eder. Köprü teslimatı görüp sahneye/haritaya/portreye yerleştirir.
//
// Dosyalar:  <id>.json (iş) · <id>.claimed (ajan aldı: { at, agent }) · <id>.result.json (teslim/başarısız)
//            agents.json (v4.66: kotası dolan ajanlar)
// Biten işler done/ altına taşınır. Klasör git-ignored ve tarayıcıya hiç sunulmaz.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PRIMARY_MEDIA_AGENT, isBackupMediaAgent, mediaAgentFamily } from '../docs/media-routing.js';

export const MEDIA_KINDS = {
  scene: { label: 'sahne görseli', aspect: '16:9' },
  // v4.55: saha krokisi 100×66 (≈3:2). 16:9 görsel kırpılıyordu, nesneler kayıyordu (4 Aralık)
  battlemap: { label: '90° kuşbakışı battlemap', aspect: '3:2', fixedAspect: true },
  portrait: { label: 'NPC portresi', aspect: '1:1' },
  image: { label: 'serbest görsel', aspect: '16:9' }
};
export const MAX_REQUESTS_PER_REPLY = 3;
export const MIN_PROMPT_CHARS = 20;
export const CLAIM_STALE_MS = 10 * 60 * 1000;
export const JOB_TIMEOUT_MS = 20 * 60 * 1000;
// v4.66: kota doldu (429). Ajan bu süre iş almaz; o işi hiç bir daha denemez; iş kuyrukta bekler.
export const QUOTA_COOLDOWN_MS = 60 * 60 * 1000;
const QUOTA_RE = /\b429\b|quota|kota|rate.?limit|resource.?exhausted|limit (?:reached|exceeded)|too many requests/i;
export const isQuotaReason = (reason) => QUOTA_RE.test(String(reason || ''));
/** Ajan adı: --agent ile verilen kısa ad (yoksa "isimsiz"). */
export const cleanAgentName = (raw) => String(raw || '').trim().toLowerCase().replace(/[^a-z0-9ğüşıöç_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'isimsiz';
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);

export const agentsFile = (dir) => path.join(dir, 'agents.json');
const mediaSettingsFile = (dir) => path.join(dir, 'media-settings.json');
export const jobFile = (dir, id) => path.join(dir, `${id}.json`);
export const claimFile = (dir, id) => path.join(dir, `${id}.claimed`);
export const resultFile = (dir, id) => path.join(dir, `${id}.result.json`);

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}
function writeJsonAtomic(file, data) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

/**
 * GM'in mediaRequests listesini doğrular. Köprü ve check-reply aynı kuralı kullanır.
 * @returns {{ jobs: object[], problems: string[] }}
 */
export function normalizeMediaRequests(list, state, { turn = state?.turnNumber || 0, sessionId = state?.gmSessionId, extraNpcIds = [] } = {}) {
  const jobs = [];
  const problems = [];
  if (list == null) return { jobs, problems };
  if (!Array.isArray(list)) return { jobs, problems: ['mediaRequests bir dizi olmalı.'] };
  if (list.length > MAX_REQUESTS_PER_REPLY) problems.push(`mediaRequests en fazla ${MAX_REQUESTS_PER_REPLY} iş olabilir; fazlası yok sayıldı.`);
  const npcIds = new Set([...(state?.codex?.npcs || []).map((n) => n.id), ...extraNpcIds]);
  // Aynı cevaptaki işler GM'in yazdığı sırayla üretilsin: aynı milisaniyeye düşerlerse sıra dosya sistemine kalıyordu
  const createdBase = Date.now();
  for (const raw of list.slice(0, MAX_REQUESTS_PER_REPLY)) {
    if (!isObj(raw)) { problems.push('mediaRequests içinde nesne olmayan bir kayıt var.'); continue; }
    const kind = raw.kind;
    const label = `mediaRequests "${raw.id || kind || '?'}"`;
    if (!MEDIA_KINDS[kind]) { problems.push(`${label}: kind "${kind}" geçersiz (${Object.keys(MEDIA_KINDS).join(' | ')}).`); continue; }
    const prompt = String(raw.prompt || '').trim();
    if (prompt.length < MIN_PROMPT_CHARS) { problems.push(`${label}: prompt çok kısa (en az ${MIN_PROMPT_CHARS} karakter; ne görüneceğini somut anlat).`); continue; }
    const target = {};
    if (kind === 'scene') target.sceneTitle = state?.scene?.title || null;
    if (kind === 'battlemap') target.mapTitle = state?.tacticalMap?.title || null;
    if (kind === 'portrait') {
      const npcId = String(raw.npcId || '').trim();
      if (!npcId || !npcIds.has(npcId)) { problems.push(`${label}: portre için codex'te olan bir "npcId" gerekli (aynı cevapta codexAdd ile de ekleyebilirsin).`); continue; }
      target.npcId = npcId;
    }
    const id = `${kind}_t${String(turn).padStart(3, '0')}_${slug(raw.id) || crypto.randomBytes(3).toString('hex')}`;
    jobs.push({
      id,
      sessionId: sessionId || null,
      kind,
      kindLabel: MEDIA_KINDS[kind].label,
      prompt: prompt.slice(0, 1500),
      ...(kind === 'battlemap' ? {
        constraints: '90 derece tam kuşbakışı YALNIZCA sabit mekân çiz (yol, bina, duvar, sabit barikat, rampa, enkaz). Hareketli oyuncu minibüsü, devriye araçları, insanlar, dronlar, yazı ve ızgara ASLA arka plana boyanmasın — onlar üst katmanda hareketli SVG olarak çizilir.',
        // v4.73: krokideki sabit nesneler (x,y merkez; x 0..100 soldan sağa, y 0..66 yukarıdan aşağıya)
        ...(battlemapLayout(state?.tacticalMap).length ? { layout: battlemapLayout(state?.tacticalMap) } : {})
      } : {}),
      aspect: !MEDIA_KINDS[kind].fixedAspect && typeof raw.aspect === 'string' && /^\d{1,2}:\d{1,2}$/.test(raw.aspect) ? raw.aspect : MEDIA_KINDS[kind].aspect,
      fileName: `${id}.jpg`,
      target,
      turn,
      createdAt: new Date(createdBase + jobs.length).toISOString(),
      status: 'pending'
    });
  }
  return { jobs, problems };
}

// v4.73: battlemap hizalama (4 Aralık incelemesi 16c). İş, krokideki sabit nesnelerin yerleşimini taşır;
// Görsel Ajanı teslimde nesnelerin görseldeki gerçek konumlarını bildirebilir (--props), köprü hizalar.
const LAYOUT_SKIP_KINDS = new Set(['vehicle', 'smoke']); // hareketli/geçici: arka plana boyanmaz
const LAYOUT_MAX = 24;
const r1 = (v) => Math.round(Number(v) * 10) / 10;
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v)));

/** Krokideki sabit nesneler: [{ id, label, kind, x, y, w, h }] (x,y merkez; 100×66 ızgara). */
export function battlemapLayout(tm) {
  return (Array.isArray(tm?.props) ? tm.props : [])
    .filter((p) => p?.id && !LAYOUT_SKIP_KINDS.has(p.kind) && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
    .slice(0, LAYOUT_MAX)
    .map((p) => ({ id: p.id, label: p.label || p.id, kind: p.kind || 'cover', x: r1(p.x), y: r1(p.y), w: r1(p.w ?? 14), h: r1(p.h ?? 10) }));
}

/**
 * Görsel Ajanının bildirdiği konumlar → { id: { x, y, w?, h? } }. Kabul: { id: {x,y} }, { id: [x,y] } ya da [{ id, x, y }].
 * Geçersiz kayıtlar atılır; değerler ızgaraya kırpılır.
 */
export function cleanPropPositions(raw) {
  const out = {};
  const entries = Array.isArray(raw) ? raw.map((e) => [e?.id, e]) : (raw && typeof raw === 'object' ? Object.entries(raw) : []);
  for (const [rawId, v] of entries.slice(0, 60)) {
    const id = String(rawId || '').trim().slice(0, 48);
    const pt = Array.isArray(v) ? { x: v[0], y: v[1], w: v[2], h: v[3] } : v;
    if (!id || !pt || !Number.isFinite(Number(pt.x)) || !Number.isFinite(Number(pt.y))) continue;
    out[id] = { x: r1(clampN(pt.x, 2, 98)), y: r1(clampN(pt.y, 4, 62)) };
    if (Number.isFinite(Number(pt.w)) && Number(pt.w) > 0) out[id].w = r1(clampN(pt.w, 1, 96));
    if (Number.isFinite(Number(pt.h)) && Number(pt.h) > 0) out[id].h = r1(clampN(pt.h, 1, 58));
  }
  return out;
}

/**
 * Nesneleri görseldeki yerlerine çeker; nesnenin üstünde/arkasında duran jetonlar da aynı kadar kayar.
 * → { moved: [{ id, label, from:{x,y}, to:{x,y} }], unknown: [id] }
 */
export function alignPropsToBackdrop(tm, positions) {
  const moved = [];
  const unknown = [];
  const props = Array.isArray(tm?.props) ? tm.props : [];
  const tokens = Array.isArray(tm?.tokens) ? tm.tokens : [];
  const shifted = new Set();
  for (const [id, pos] of Object.entries(positions || {})) {
    const p = props.find((x) => x.id === id);
    if (!p) { unknown.push(id); continue; }
    const from = { x: Number(p.x), y: Number(p.y) };
    const w = Number(p.w ?? 14);
    const h = Number(p.h ?? 10);
    const dx = pos.x - from.x;
    const dy = pos.y - from.y;
    const resized = (pos.w != null && pos.w !== w) || (pos.h != null && pos.h !== h);
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && !resized) continue;
    for (const t of tokens) {
      if (shifted.has(t.id) || !Number.isFinite(Number(t.x)) || !Number.isFinite(Number(t.y))) continue;
      if (Math.abs(t.x - from.x) <= w / 2 + 2 && Math.abs(t.y - from.y) <= h / 2 + 2) {
        t.x = r1(clampN(t.x + dx, 4, 96));
        t.y = r1(clampN(t.y + dy, 5, 61));
        shifted.add(t.id);
      }
    }
    p.x = pos.x;
    p.y = pos.y;
    if (pos.w != null) p.w = pos.w;
    if (pos.h != null) p.h = pos.h;
    moved.push({ id, label: p.label || id, from, to: { x: pos.x, y: pos.y } });
  }
  return { moved, unknown, shiftedTokens: [...shifted] };
}

/**
 * v4.75: battlemap teslim komutu için --props şablonu, tırnaksız düz biçim: "konteyner:50:30/rampa:10:55"
 * (bash, PowerShell ve cmd'de tırnak gerekmez). layout yoksa ya da id düz biçime uymuyorsa ''.
 */
export function propsTemplate(job) {
  if (job?.kind !== 'battlemap' || !Array.isArray(job.layout) || !job.layout.length) return '';
  const parts = job.layout.map((p) => `${p.id}:${p.x}:${p.y}`);
  return parts.every((x) => PLAIN_PROP_RE.test(x)) ? parts.join('/') : '';
}

const PLAIN_PROP_RE = /^[\p{L}\p{N}_.-]+:-?\d+(?:\.\d+)?:-?\d+(?:\.\d+)?$/u;
/** "konteyner:50:30/rampa:10:55" → { konteyner: [50, 30], rampa: [10, 55] }; biçim değilse null. */
export function parsePlainProps(raw) {
  const parts = String(raw || '').trim().split('/').filter(Boolean);
  if (!parts.length || !parts.every((x) => PLAIN_PROP_RE.test(x))) return null;
  return Object.fromEntries(parts.map((x) => {
    const [id, px, py] = x.split(':');
    return [id, [Number(px), Number(py)]];
  }));
}

/**
 * v4.77: Hiçbir Görsel Ajanının almadığı işler (Görsel Ajanı açık değil ya da sessizce durdu).
 * Hazırlık işleri (oturum öncesi), kotaya takılıp bekleyenler ve başka GM oturumunun işleri sayılmaz;
 * sahibi 10 dk'dır ses vermeyen iş yeniden sahipsiz sayılır. → [{ id, kind, ageMin }]
 */
export function unclaimedJobs(jobs, { now = Date.now(), idleMs, sessionId = null } = {}) {
  return (Array.isArray(jobs) ? jobs : [])
    .filter((j) => j && !j.result && !j.prep && !j.quotaHeld && !j.waitForBattlemaps?.length
      && (!sessionId || !j.sessionId || j.sessionId === sessionId)
      && (!j.claimedAt || now - Number(j.claimedAt) > CLAIM_STALE_MS)
      && now - Date.parse(j.createdAt) > idleMs)
    .map((j) => ({ id: j.id, kind: j.kind, ageMin: Math.round((now - Date.parse(j.createdAt)) / 60000) }));
}

export function writeJobs(dir, jobs) {
  fs.mkdirSync(dir, { recursive: true });
  for (const job of jobs) writeJsonAtomic(jobFile(dir, job.id), job);
}

/** Kuyruktaki işler (en eskiden yeniye), sahiplik ve teslim bilgisiyle. */
export function listJobs(dir) {
  if (!fs.existsSync(dir)) return [];
  const jobs = fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json') && !f.endsWith('.result.json') && f !== 'agents.json' && f !== 'media-settings.json')
    .map((f) => readJson(path.join(dir, f)))
    .filter((j) => j && j.id)
    .map((j) => {
      let claimedAt = null;
      let claimedBy = null;
      try {
        claimedAt = fs.statSync(claimFile(dir, j.id)).mtimeMs;
        claimedBy = readJson(claimFile(dir, j.id))?.agent || null;
      } catch { /* not claimed */ }
      return { ...j, claimedAt, claimedBy, result: readJson(resultFile(dir, j.id)) };
    })
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id)));
  const unfinishedMaps = new Set(jobs.filter((job) => job.kind === 'battlemap'
    && (!job.result || (job.result.status === 'failed' && job.result.quota))).map((job) => job.id));
  for (const job of jobs) {
    if (job.waitForBattlemaps?.some((id) => unfinishedMaps.has(id))) job.waitingForBattlemap = true;
  }
  return jobs;
}

/** Sahnenin zaman aşımı ve sahipsizlik süreleri kroki bekleyişi bittiğinde başlar. */
export function releaseSceneJob(dir, id, now) {
  const file = jobFile(dir, id);
  const job = readJson(file);
  if (!job?.waitForBattlemaps?.length) return;
  delete job.waitForBattlemaps;
  job.createdAt = new Date(now).toISOString();
  writeJsonAtomic(file, job);
}

// Host preference, kept out of session saves. Older installs default to backup enabled.
export function mediaBackupEnabled(dir) {
  return readJson(mediaSettingsFile(dir))?.backupEnabled !== false;
}

export function setMediaBackupEnabled(dir, enabled) {
  if (typeof enabled !== 'boolean') throw new TypeError('backupEnabled boolean olmalı.');
  fs.mkdirSync(dir, { recursive: true });
  writeJsonAtomic(mediaSettingsFile(dir), { backupEnabled: enabled });
}

/** Ajanların durumu (kota): { [ajan]: { quotaUntil, quotaAt, reason } }. */
export function readAgents(dir) {
  const data = readJson(agentsFile(dir));
  return isObj(data) ? data : {};
}

/** Ajanın kotası ne zamana kadar dolu (ms; dolu değilse 0). */
function quotaUntilFor(agents, agent, now) {
  const family = mediaAgentFamily(cleanAgentName(agent));
  return Object.entries(agents).reduce((latest, [name, quota]) => {
    const until = Number(quota?.quotaUntil);
    return mediaAgentFamily(name) === family && until > now ? Math.max(latest, until) : latest;
  }, 0);
}

export function agentQuotaUntil(dir, agent, now = Date.now()) {
  return quotaUntilFor(readAgents(dir), agent, now);
}

export function markAgentQuota(dir, agent, reason = '', now = Date.now()) {
  fs.mkdirSync(dir, { recursive: true });
  const agents = readAgents(dir);
  const name = cleanAgentName(agent);
  agents[name] = { quotaAt: now, quotaUntil: now + QUOTA_COOLDOWN_MS, reason: String(reason || '').slice(0, 200) };
  writeJsonAtomic(agentsFile(dir), agents);
  return agents[name];
}

/**
 * Görsel ajanı için: sahiplenilmemiş (ya da sahipliği bayatlamış) en eski işi atomik olarak al.
 * v4.66: kotası dolu ajan iş almaz; kotaya takıldığı işi bir daha almaz (blockedAgents).
 */
export function claimNextJob(dir, now = Date.now(), { agent = null } = {}) {
  const name = cleanAgentName(agent);
  const backup = isBackupMediaAgent(name);
  if (backup && !mediaBackupEnabled(dir)) return null;
  const agents = readAgents(dir);
  if (quotaUntilFor(agents, name, now)) return null;
  const family = mediaAgentFamily(name);
  const primaryLimited = quotaUntilFor(agents, PRIMARY_MEDIA_AGENT, now) > 0;
  for (const job of listJobs(dir)) {
    if (job.result || job.waitingForBattlemap) continue;
    if (job.claimedAt && now - job.claimedAt < CLAIM_STALE_MS) continue;
    const blockedFamilies = (Array.isArray(job.blockedAgents) ? job.blockedAgents : []).map(mediaAgentFamily);
    if (blockedFamilies.includes(family)) continue;
    if (backup && !primaryLimited && !blockedFamilies.includes(PRIMARY_MEDIA_AGENT)) continue;
    try {
      if (job.claimedAt) fs.unlinkSync(claimFile(dir, job.id));
      fs.writeFileSync(claimFile(dir, job.id), JSON.stringify({ at: now, agent: name }), { flag: 'wx' });
      return { ...job, claimedBy: name };
    } catch { /* başka ajan aldı */ }
  }
  return null;
}

/**
 * v4.66: Kotaya takılan iş kuyruğa geri döner ve bekler (zaman aşımına uğramaz): teslim ve sahiplik
 * silinir, ajan o işin engelli listesine girer. Döner: güncel iş.
 */
export function requeueAfterQuota(dir, job, agent) {
  const name = cleanAgentName(agent);
  const current = readJson(jobFile(dir, job.id)) || job;
  const { claimedAt, claimedBy, result, ...clean } = current;
  const updated = {
    ...clean,
    quotaHeld: true,
    blockedAgents: [...new Set([...(Array.isArray(clean.blockedAgents) ? clean.blockedAgents : []), name])]
  };
  writeJsonAtomic(jobFile(dir, job.id), updated);
  for (const f of [resultFile(dir, job.id), claimFile(dir, job.id)]) {
    try { fs.unlinkSync(f); } catch { /* yok */ }
  }
  return updated;
}

/** campaign/media içindeki bir görsel dosyasını güvenle çözer (dizin dışına çıkışa izin yok). */
export function resolveMediaFile(mediaDir, input) {
  const name = path.basename(String(input || '').replace(/^\/media\//, '').trim());
  if (!name || !IMAGE_EXT.test(name)) return null;
  const abs = path.join(mediaDir, name);
  try {
    if (!fs.statSync(abs).isFile()) return null;
  } catch {
    return null;
  }
  return { abs, url: `/media/${name}` };
}

export function writeResult(dir, id, result) {
  if (!readJson(jobFile(dir, id))) throw new Error(`"${id}" adında bir iş yok.`);
  if (isBackupMediaAgent(result?.agent) && readJson(claimFile(dir, id))?.agent !== cleanAgentName(result.agent)) {
    throw new Error('Yedek Görsel Ajanı önce işi kendi adıyla kuyruktan almalı.');
  }
  if (fs.existsSync(resultFile(dir, id))) throw new Error(`"${id}" zaten teslim edilmiş.`);
  writeJsonAtomic(resultFile(dir, id), { ...result, finishedAt: new Date().toISOString() });
}

export function archiveJob(dir, id, suffix = '') {
  const doneDir = path.join(dir, 'done');
  fs.mkdirSync(doneDir, { recursive: true });
  for (const f of [jobFile(dir, id), claimFile(dir, id), resultFile(dir, id)]) {
    try { fs.renameSync(f, path.join(doneDir, `${suffix}${path.basename(f)}`)); } catch { /* yok */ }
  }
}

/**
 * Teslim edilen görseli duruma yerleştirir. Hedef artık geçerli değilse (sahne değişti, NPC yok)
 * yerleştirmez; GM'e görselin hazır olduğunu söyler, istediği zaman kendisi kullanır.
 * @returns {{ applied: boolean, note: string }}
 */
export function clearMediaPending(state, id) {
  if (state.scene?.mediaPending === id) delete state.scene.mediaPending;
  if (state.tacticalMap?.backdropPending === id) delete state.tacticalMap.backdropPending;
}

export function applyMediaResult(state, job, url) {
  clearMediaPending(state, job.id);
  // v4.67: Hazırlık Ajanının oturum öncesi ısmarladığı sahne/battlemap kendiliğinden yerleşmez
  if (job.prep && job.kind !== 'portrait') {
    const use = job.kind === 'battlemap' ? 'tacticalMapPatch.backdropUrl' : 'scenePatch.mediaUrl';
    return { applied: false, note: `🗂️ Hazırlık görseli hazır: ${url} (${job.kindLabel}: "${String(job.prompt || '').slice(0, 70)}…"). O mekâna geçince ${use} ile kullan.` };
  }
  if (job.kind === 'scene') {
    if (state.scene && state.scene.title === job.target?.sceneTitle) {
      state.scene.mediaType = 'image';
      state.scene.mediaUrl = url;
      return { applied: true, note: `🖼️ Sahne görseli hazır ve yerleştirildi: ${url} ("${state.scene.title}").` };
    }
    return { applied: false, note: `🖼️ ${url} hazır ama sahne değişti ("${job.target?.sceneTitle}" → "${state.scene?.title}"); yerleştirilmedi. Uygunsa scenePatch.mediaUrl ile kullan.` };
  }
  if (job.kind === 'battlemap') {
    if (state.tacticalMap && (job.target?.mapTitle == null || state.tacticalMap.title === job.target.mapTitle)) {
      state.tacticalMap.backdropUrl = url;
      const localRel = `campaign${url}`;
      // v4.73: Görsel Ajanı nesnelerin görseldeki yerini bildirdiyse köprü hizalar
      const positions = cleanPropPositions(job.result?.props);
      if (Object.keys(positions).length) {
        const { moved, unknown, shiftedTokens } = alignPropsToBackdrop(state.tacticalMap, positions);
        const list = moved.map((m) => `${m.label} (${m.from.x},${m.from.y}→${m.to.x},${m.to.y})`).join(', ');
        return {
          applied: true,
          aligned: moved.length,
          note: `🗺️ Battlemap hazır ve saha krokisine yerleştirildi: ${url}. Görsel Ajanı nesne konumlarını bildirdi; köprü hizaladı: ${moved.length ? list : 'hepsi zaten yerindeydi'}${shiftedTokens.length ? `; üstlerindeki ${shiftedTokens.length} jeton da kaydırıldı` : ''}.${unknown.length ? ` Krokide olmayan: ${unknown.join(', ')}.` : ''} Yeni konumlara göre anlat.`
        };
      }
      return {
        applied: true,
        note: `🗺️ Battlemap hazır ve saha krokisine yerleştirildi: ${url}. HİZALAMA: ${localRel} dosyasını read_file ile incele (görselin tamamı kırpılmadan 100×66 ızgaraya oturur: x=0 sol kenar..100 sağ kenar, y=0 üst kenar..66 alt kenar) ve kayık kalan props/tokens konumlarını bu turdaki tacticalMapPatch ile tam nesnelerin üstüne çek.`
      };
    }
    return { applied: false, note: `🗺️ ${url} hazır ama saha krokisi değişti; yerleştirilmedi. Uygunsa tacticalMapPatch.backdropUrl ile kullan.` };
  }
  if (job.kind === 'portrait') {
    const npc = (state.codex?.npcs || []).find((n) => n.id === job.target?.npcId);
    if (npc) {
      npc.portrait = url;
      return { applied: true, note: `👤 ${npc.name || npc.id} portresi hazır ve dosyasına eklendi: ${url}. Feed'de bu NPC konuşurken "portrait": "${url}" kullanabilirsin.` };
    }
    return { applied: false, note: `👤 ${url} hazır ama "${job.target?.npcId}" codex'te yok; yerleştirilmedi.` };
  }
  return { applied: false, note: `🖼️ Görsel hazır: ${url}. İstediğin yerde kullan (scenePatch.mediaUrl, feed portrait, battlemap).` };
}

/** Bekleyen işlerin tur paketine konacak kısa özeti (yoksa undefined). */
export function pendingSummary(dir, now = Date.now()) {
  const pending = listJobs(dir).filter((j) => !j.result).map((j) => ({
    id: j.id, kind: j.kind, claimed: Boolean(j.claimedAt), ageSec: Math.round((now - Date.parse(j.createdAt)) / 1000),
    ...(j.waitingForBattlemap ? { waitingForBattlemap: true } : {}),
    ...(j.quotaHeld ? { held: true } : {})
  }));
  return pending.length ? pending : undefined;
}
