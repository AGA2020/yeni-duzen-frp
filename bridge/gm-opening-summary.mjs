import fs from 'node:fs';
import { departureStatus } from '../docs/departure.js';
import { maxStressOf, willpowerOf } from '../docs/items.js';
import { CAST_MAX, currentSceneNpcs, readNpcProfiles } from './npc-cast.mjs';
import { bindCardsToCodex } from './npc-presence.mjs';
import { sceneContinuity } from './scene-continuity.mjs';

const TEAM_LIMIT = 12;
const CLOCK_LIMIT = 4;
const OUTLINE_GROUPS = new Map([
  ['kalıcı kararlar', 'decisions'],
  ['kalıcı kazanımlar ve bedeller', 'decisions'],
  ['açık iplikler', 'openThreads'],
  ['açık hikâye başlıkları', 'openThreads']
]);
const OUTLINE_LIMITS = { decisions: 4, openThreads: 5 };

function clip(value, limit) {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/gu, ' ').trim();
  if (!text) return undefined;
  return text.length <= limit ? text : `${text.slice(0, limit - 1).trimEnd()}…`;
}

function playerStatus(player) {
  return {
    name: clip(player.name || player.id, 60),
    hp: Number.isFinite(player.hp) && Number.isFinite(player.maxHp) ? `${player.hp}/${player.maxHp}` : undefined,
    stress: Number.isFinite(player.stress) ? `${player.stress}/${maxStressOf(player)}` : undefined,
    willpower: willpowerOf(player),
    ...(player.alive === false ? { fallen: true } : {}),
    ...(player.alive !== false && player.dyingTurns > 0 ? { dyingTurns: player.dyingTurns } : {}),
    ...(player.afk ? { afk: true } : {})
  };
}

function sceneNpcCards(state, npcPath) {
  const present = currentSceneNpcs(state).slice(0, CAST_MAX);
  if (!present.length) return [];
  const { cards, list } = readNpcProfiles(npcPath);
  const bound = bindCardsToCodex(cards, list, state.codex?.npcs);

  return present.map((npc) => {
    const profile = bound.cards[npc.id];
    const card = {
      temperament: clip(profile?.temperament, 80),
      voice: clip(profile?.voice, 80),
      want: clip(profile?.want, 100),
      fear: clip(profile?.fear, 80)
    };
    return {
      id: npc.id,
      name: clip(npc.name || npc.id, 60),
      role: clip(npc.role, 60),
      status: clip(npc.status, 80),
      card: Object.values(card).some(Boolean) ? card : undefined
    };
  });
}

function readCampaignOutline(ledgerPath) {
  let lines;
  try {
    lines = fs.readFileSync(ledgerPath, 'utf8').split(/\r?\n/u);
  } catch {
    return {};
  }
  const start = lines.findIndex((line) => /^##[ \t]+kampanya omurgası(?:[ \t]+[—–-].*)?[ \t]*$/u.test(line.toLocaleLowerCase('tr')));
  if (start < 0) return {};

  const outline = {};
  let group;
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}[ \t]+/u.test(line)) break;
    const heading = line.match(/^(?:[-*+]\s+\*\*([^*]+)\*\*\s*:?\s*|###\s+(.+))$/u);
    if (heading) {
      const label = (heading[1] || heading[2]).toLocaleLowerCase('tr')
        .replace(/:\s*$/u, '').replace(/\s*\(etkin\)\s*$/u, '').replace(/\s*&\s*/u, ' ve ').trim();
      group = OUTLINE_GROUPS.get(label);
      continue;
    }
    if (!group || outline[group]?.length === OUTLINE_LIMITS[group]) continue;
    const item = line.match(/^\s*(?:[-*+]|\d+[.)])[ \t]+(.+)$/u)?.[1];
    if (!item || /^\[x\]\s/iu.test(item)) continue;
    const text = clip(item.replace(/^\[ \]\s*/u, '').replace(/\*\*([^*]+)\*\*/gu, '$1'), 240);
    if (!text) continue;
    const entries = outline[group] ??= [];
    if (!entries.includes(text)) entries.push(text);
  }
  return outline;
}

function storySummary(state, ledgerPath) {
  if (!(state.turnNumber > 0)) return undefined;
  const story = readCampaignOutline(ledgerPath);
  const recap = state.recap;
  const summary = clip(recap?.summary, 1100);
  if (summary && !(recap.turnNumber > state.turnNumber)) {
    story.lastSession = { turnNumber: recap.turnNumber, title: clip(recap.title, 100), summary };
  }
  return Object.keys(story).length ? story : undefined;
}

export function buildGmOpeningSummary(state, { npcPath, ledgerPath }) {
  const scene = state.scene || {};
  const continuity = sceneContinuity(state);
  const recent = continuity?.recent || [];
  const latestBeat = recent.findLast((entry) => entry.type === 'narration') || recent.at(-1);
  const summary = clip(scene.summary, 320);
  const beat = clip(latestBeat?.text, 220);
  const roster = Object.values(state.players || {}).filter(Boolean);
  const clocks = (Array.isArray(state.clocks) ? state.clocks : []).filter((clock) =>
    clock?.completedTurn == null && Number(clock?.filled) < Number(clock?.segments));
  const openClocks = (kind) => clocks.filter((clock) => clock.kind === kind).slice(0, CLOCK_LIMIT).map((clock) => ({
    label: clip(clock.label || clock.id, 60), progress: `${Number(clock.filled)}/${Number(clock.segments)}`,
    detail: clip(clock.desc, 100)
  }));
  const departure = state.departure;
  const boarding = departure ? departureStatus(departure, state.players) : null;

  return {
    turnNumber: Number(state.turnNumber) || 0,
    phase: clip(state.phase, 32),
    sessionStatus: state.sessionClosed ? 'closed' : state.sessionClosing ? 'closing' : undefined,
    scene: {
      title: clip(scene.title, 120), sector: clip(state.sector?.name, 100),
      location: clip(scene.location, 100), summary,
      latestBeat: beat !== summary ? beat : undefined
    },
    sceneNpcs: sceneNpcCards(state, npcPath),
    team: roster.slice(0, TEAM_LIMIT).map(playerStatus),
    ...(roster.length > TEAM_LIMIT ? { additionalPlayers: roster.length - TEAM_LIMIT } : {}),
    openObjectives: openClocks('progress'),
    openDangers: openClocks('danger'),
    openNotes: (continuity?.notes || []).map((note) => clip(note.text, 160)).filter(Boolean),
    story: storySummary(state, ledgerPath),
    departure: departure ? { label: clip(departure.label, 80), destination: clip(departure.destination, 80),
      boarded: `${boarding.boarded.length}/${boarding.total}` } : undefined,
    camp: clip(state.camp?.label, 80),
    ...(state.combat?.active ? { combatRound: Number(state.combat.round) || 1 } : {})
  };
}
