// Görsel Ajanı iş kuyruğu: GM görseli kendisi üretmek yerine `mediaRequests` yazar, köprü bunları
// campaign/media_jobs/ içine iş dosyası olarak koyar. Ayrı bir Antigravity ajanı (Görsel Ajanı)
// wait-for-media-job.mjs ile işi alır, görseli üretip campaign/media/ içine kaydeder ve
// media-job.mjs done ile teslim eder. Köprü teslimatı görüp sahneye/haritaya/portreye yerleştirir.
//
// Dosyalar:  <id>.json (iş) · <id>.claimed (ajan aldı) · <id>.result.json (teslim/başarısız)
// Biten işler done/ altına taşınır. Klasör git-ignored ve tarayıcıya hiç sunulmaz.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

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
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);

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
        constraints: '90 derece tam kuşbakışı YALNIZCA sabit mekân çiz (yol, bina, duvar, sabit barikat, rampa, enkaz). Hareketli oyuncu minibüsü, devriye araçları, insanlar, dronlar, yazı ve ızgara ASLA arka plana boyanmasın — onlar üst katmanda hareketli SVG olarak çizilir.'
      } : {}),
      aspect: !MEDIA_KINDS[kind].fixedAspect && typeof raw.aspect === 'string' && /^\d{1,2}:\d{1,2}$/.test(raw.aspect) ? raw.aspect : MEDIA_KINDS[kind].aspect,
      fileName: `${id}.jpg`,
      target,
      turn,
      createdAt: new Date().toISOString(),
      status: 'pending'
    });
  }
  return { jobs, problems };
}

export function writeJobs(dir, jobs) {
  fs.mkdirSync(dir, { recursive: true });
  for (const job of jobs) writeJsonAtomic(jobFile(dir, job.id), job);
}

/** Kuyruktaki işler (en eskiden yeniye), sahiplik ve teslim bilgisiyle. */
export function listJobs(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.json') && !f.endsWith('.result.json'))
    .map((f) => readJson(path.join(dir, f)))
    .filter((j) => j && j.id)
    .map((j) => {
      let claimedAt = null;
      try { claimedAt = fs.statSync(claimFile(dir, j.id)).mtimeMs; } catch { /* not claimed */ }
      return { ...j, claimedAt, result: readJson(resultFile(dir, j.id)) };
    })
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

/** Görsel ajanı için: sahiplenilmemiş (ya da sahipliği bayatlamış) en eski işi atomik olarak al. */
export function claimNextJob(dir, now = Date.now()) {
  for (const job of listJobs(dir)) {
    if (job.result) continue;
    if (job.claimedAt && now - job.claimedAt < CLAIM_STALE_MS) continue;
    try {
      if (job.claimedAt) fs.unlinkSync(claimFile(dir, job.id));
      fs.writeFileSync(claimFile(dir, job.id), String(now), { flag: 'wx' });
      return job;
    } catch { /* başka ajan aldı */ }
  }
  return null;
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
    id: j.id, kind: j.kind, claimed: Boolean(j.claimedAt), ageSec: Math.round((now - Date.parse(j.createdAt)) / 1000)
  }));
  return pending.length ? pending : undefined;
}
