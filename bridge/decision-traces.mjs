// Public campaign consequences only; these records never alter rolls, stress or trust.
import { findPlanLeak } from './writing-aid.mjs';

const ID = /^[a-z0-9_-]{1,48}$/;
const OPEN_LIMIT = 5;
const CLOSED_LIMIT = 3;
const FIELDS = { title: 64, cause: 180, scope: 96, effect: 180, repair: 180 };
const isRecord = (raw) => raw && typeof raw === 'object' && !Array.isArray(raw);

function textOf(raw, limit) {
  if (typeof raw !== 'string' || findPlanLeak({ feedEntries: [{ text: raw }] })) return '';
  const text = raw.replace(/\s+/gu, ' ').trim();
  return text.length <= limit ? text : '';
}

function pick(raw, fields) {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !ID.test(raw.id)
    || Object.keys(raw).some((k) => k !== 'id' && !Object.hasOwn(fields, k))) return null;
  const clean = { id: raw.id };
  for (const [key, limit] of Object.entries(fields)) {
    const value = textOf(raw[key], limit);
    if (!value) return null;
    clean[key] = value;
  }
  return clean;
}

function cards(state) {
  return Array.isArray(state?.codex?.traces) ? state.codex.traces : [];
}

export function activeDecisionTraces(state) {
  return cards(state).filter((card) => isRecord(card) && card.closedTurn == null).slice(0, OPEN_LIMIT);
}

// Shared by the GM draft checker and the bridge. Invalid entries are skipped, not applied silently.
export function planDecisionTraces(state, patch) {
  const result = { traces: null, warnings: [], events: [] };
  if (patch === undefined) return result;
  const { warnings, events } = result;
  if (!isRecord(patch) || Object.keys(patch).some((k) => k !== 'open' && k !== 'close')) {
    warnings.push('tracePatch yalnız open ve close dizileri içeren bir nesne olmalı.');
    return result;
  }
  const read = (key) => {
    if (patch[key] === undefined) return [];
    if (Array.isArray(patch[key])) return patch[key];
    warnings.push(`tracePatch.${key} bir dizi olmalı.`);
    return [];
  };
  const active = new Map(activeDecisionTraces(state).map((card) => [card.id, card]));
  const closed = cards(state).filter((card) => card?.closedTurn != null);
  const closedIds = new Set(closed.map((card) => card.id));
  const turn = state.turnNumber || 0;
  for (const raw of read('close')) {
    const entry = pick(raw, { outcome: 180 });
    if (!entry || !active.has(entry.id)) {
      warnings.push('tracePatch.close için açık iz id’si ve 1–180 karakterlik görünür sonuç gerekli.');
      continue;
    }
    const card = active.get(entry.id);
    active.delete(entry.id);
    closedIds.add(entry.id);
    closed.push({ ...card, closedTurn: turn, outcome: entry.outcome });
    events.push({ speaker: 'İZ KAPANDI', text: `${card.title}: ${entry.outcome}` });
  }
  for (const raw of read('open')) {
    const entry = pick(raw, FIELDS);
    if (!entry) {
      warnings.push('tracePatch.open için id, title, cause, scope, effect ve repair alanlarında kısa ve oyunculara açık metin gerekli.');
      continue;
    }
    if (closedIds.has(entry.id)) {
      warnings.push(`tracePatch.open (${entry.id}): iz kapanmış; gerçekten yeni bir izse yeni id kullan.`);
      continue;
    }
    const old = active.get(entry.id);
    if (!old && active.size >= OPEN_LIMIT) {
      warnings.push(`tracePatch.open (${entry.id}): en çok ${OPEN_LIMIT} açık iz tutulabilir.`);
      continue;
    }
    active.set(entry.id, { ...entry, openedTurn: old?.openedTurn ?? turn });
    if (!old) events.push({ speaker: 'YENİ İZ', text: `${entry.title} · ${entry.scope}. Ayrıntılar Kodeks → İzler’de.` });
  }
  const traces = [...active.values(), ...closed.slice(-CLOSED_LIMIT)];
  if (JSON.stringify(cards(state)) !== JSON.stringify(traces)) result.traces = traces;
  result.warnings = [...new Set(warnings)];
  return result;
}
