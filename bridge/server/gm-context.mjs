import { createHash } from 'node:crypto';
import path from 'node:path';
import { summarizeGmRoll } from '../gm-roll-summary.mjs';
import { LOGS_DIR, readJsonSafe, writeJsonAtomic } from './store.mjs';

const CONTEXT_PATH = path.join(LOGS_DIR, 'gm-packet-context.json');

const ROLL_FIELDS = [
  'missionId', 'chapter', 'chapterOpening', 'clocks', 'combat', 'allyInventories',
  'exploreMoves', 'patrolEvents', 'noiseEvents', 'doorEvents', 'triggerEvents', 'exploreHalt',
  'camp', 'departure', 'liveSceneResults', 'tableLimits', 'coverAvailable', 'squadEffects',
  'stash', 'mediaJobs', 'mediaQuota', 'mediaBackupEnabled'
];
const OPTIONAL_STATE_FIELDS = ['chapter', 'exploreHalt', 'camp', 'departure', 'stash', 'allyInventories', 'mediaJobs', 'mediaQuota'];
const OPTIONAL_AID_FIELDS = ['continuity', 'offSceneCaptives', 'hiddenNpcEscapes'];
const MAP_COLLECTIONS = new Set(['props', 'zones', 'tokens']);

const asJson = (value) => JSON.stringify(value);
const digest = (value) => value === undefined ? undefined : createHash('sha256').update(asJson(value)).digest('base64url');

function changedEntries(previous, current) {
  const prior = new Map(previous.map((entry) => [entry.id, entry]));
  const upsert = [];
  for (const entry of current) {
    const old = prior.get(entry.id);
    prior.delete(entry.id);
    if (!old) {
      upsert.push(entry);
      continue;
    }
    const fields = Object.entries(entry).filter(([key, value]) => key !== 'id' && asJson(value) !== asJson(old[key]));
    const unset = Object.keys(old).filter((key) => old[key] !== undefined && entry[key] === undefined);
    if (fields.length || unset.length) {
      upsert.push({ id: entry.id, ...Object.fromEntries(fields), ...(unset.length ? { unset } : {}) });
    }
  }
  const remove = [...prior.keys()];
  return upsert.length || remove.length ? { upsert, remove } : undefined;
}

function indexedMapCollection(entries) {
  return Array.isArray(entries) && entries.every((entry) => typeof entry?.id === 'string' && entry.id)
    && new Set(entries.map(({ id }) => id)).size === entries.length;
}

function mapCollectionChanges(previous, current) {
  const previousIds = new Set(previous.map(({ id }) => id));
  const order = current.map(({ id }) => id);
  const retained = new Set(order);
  const defaultOrder = [...previousIds].filter((id) => retained.has(id)).concat(order.filter((id) => !previousIds.has(id)));
  const changes = changedEntries(previous, current);
  if (defaultOrder.every((id, index) => id === order[index])) return changes;
  return { ...(changes || { upsert: [], remove: [] }), order };
}

function tacticalMapChanges(previous, current) {
  const collections = {};
  const set = [];
  const unset = [];
  for (const key of new Set([...Object.keys(previous), ...Object.keys(current)])) {
    const before = previous[key];
    const after = current[key];
    if (asJson(before) === asJson(after)) continue;
    if (after === undefined) unset.push(key);
    else if (MAP_COLLECTIONS.has(key) && indexedMapCollection(before) && indexedMapCollection(after)) {
      const changes = mapCollectionChanges(before, after);
      if (changes) collections[key] = changes;
    } else set.push([key, after]);
  }
  return {
    ...collections,
    ...(set.length ? { set: Object.fromEntries(set) } : {}),
    ...(unset.length ? { unset } : {})
  };
}

function compactTacticalMap(packet, previous, next) {
  if (next.full || packet.eventType === 'opening_map' || previous.sceneTitle !== next.sceneTitle
    || previous.mapScene !== next.mapScene || previous.tacticalMap === undefined) return;
  const before = previous.tacticalMap;
  const after = next.tacticalMap;
  // A map appearing or being cleared replaces the old base, including an explicit null on clear.
  if ((before === null) !== (after === null)) return;
  delete packet.tacticalMap;
  if (before === null) return;
  const changes = tacticalMapChanges(before, after);
  if (Object.keys(changes).length) packet.tacticalMapChanges = changes;
}

function slimRoll(packet, previous, next) {
  const removed = OPTIONAL_STATE_FIELDS.filter((key) => previous.fields[key] && !next.fields[key]);
  for (const key of OPTIONAL_AID_FIELDS) {
    if (previous.aidFields[key] && !next.aidFields[key]) removed.push(`writingAid.${key}`);
  }
  if (removed.length) packet.contextRemoved = removed;
  for (const key of ROLL_FIELDS) {
    if (next.fields[key] === previous.fields[key]) delete packet[key];
  }
  for (const key of Object.keys(next.aidFields)) {
    if (next.aidFields[key] === previous.aidFields[key]) delete packet.writingAid[key];
  }
  if (!packet.actions?.length) delete packet.actions;
  if (!packet.gmNotes?.length) delete packet.gmNotes;
  if (packet.briefMode === 'short') delete packet.gmBrief;
}

export function prepareGmContext(state, packet) {
  // Compare with the last answered packet. A request can be replaced before Neon sees it.
  const cache = state.gmPacketContext ??= {};
  const contextFile = readJsonSafe(CONTEXT_PATH, []);
  const saved = Array.isArray(contextFile) ? contextFile : [];
  const previous = saved.find((record) => record.requestId === cache.acknowledged);
  const comparable = previous?.sessionId === packet.sessionId && previous?.protocolVersion === packet.protocolVersion;
  const full = cache.requested || !comparable || packet.eventType === 'start_campaign';
  const { cast, ...writingAid } = packet.writingAid || {};
  const sceneTitle = state.scene?.title || null;
  const resolvedRolls = packet.resolvedRolls;
  const next = {
    requestId: packet.requestId, sessionId: packet.sessionId, protocolVersion: packet.protocolVersion,
    full: Boolean(full),
    roster: structuredClone(packet.rosterSnapshot), cast: structuredClone(cast || []),
    triggers: structuredClone(packet.triggers || []),
    sceneTitle, mapScene: state.tacticalMapScene ?? sceneTitle,
    tacticalMap: structuredClone(packet.tacticalMap ?? null),
    ...(resolvedRolls?.length ? { resolvedRolls } : {}),
    fields: Object.fromEntries(ROLL_FIELDS.filter((key) => packet[key] !== undefined).map((key) => [key, digest(packet[key])])),
    aidFields: Object.fromEntries(Object.entries(writingAid).map(([key, value]) => [key, digest(value)]))
  };
  // Keep the currently published request until the next one is safely committed to public state.
  const retained = saved.filter((record) => record.requestId === cache.acknowledged || record.requestId === cache.pending?.requestId);
  writeJsonAtomic(CONTEXT_PATH, [...retained, next]);
  cache.pending = { requestId: next.requestId, full: next.full };
  packet.contextMode = full ? 'full' : 'changes';
  if (resolvedRolls?.length) {
    packet.rollFormat = 'summary';
    packet.resolvedRolls = resolvedRolls.map(summarizeGmRoll);
  }
  if (comparable && (!full || packet.eventType === 'roll_result')) packet.contextBaseRequestId = previous.requestId;
  if (comparable) compactTacticalMap(packet, previous, next);
  if (comparable && packet.eventType === 'roll_result') slimRoll(packet, previous, next);
  if (full) {
    packet.triggers = next.triggers;
    return;
  }
  delete packet.rosterSnapshot;
  delete packet.triggers;
  packet.rosterChanges = changedEntries(previous.roster, next.roster);
  packet.triggerChanges = changedEntries(previous.triggers, next.triggers);
  const castChanges = changedEntries(previous.cast, next.cast);
  // slimRoll edits the writing aids in the outgoing packet. The snapshot above always keeps their digests.
  if (packet.writingAid) {
    delete packet.writingAid.cast;
    if (castChanges) packet.writingAid.castChanges = castChanges;
    if (!Object.keys(packet.writingAid).length) delete packet.writingAid;
  } else if (castChanges) packet.writingAid = { castChanges };
}

export function acknowledgeGmContext(state, reply) {
  const cache = state.gmPacketContext ??= {};
  if (cache.pending?.requestId === reply.requestId && state.gmSessionId === reply.sessionId) {
    cache.acknowledged = cache.pending.requestId;
    if (cache.pending.full) delete cache.requested;
    delete cache.pending;
  }
  if (reply.needContext === true || reply.needBrief === true) cache.requested = true;
}
