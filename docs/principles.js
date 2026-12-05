import { chapterNumberOf } from './client-rules.js';

export const PRINCIPLE_COUNT = 3;
export const PRINCIPLE_MAX_LENGTH = 160;

export function characterPrinciples(player) {
  const values = Array.isArray(player?.principles) ? player.principles : [player?.principle];
  return [...new Set(values.slice(0, PRINCIPLE_COUNT).map((value) => typeof value === 'string'
    ? value.trim().slice(0, PRINCIPLE_MAX_LENGTH)
    : '').filter(Boolean))];
}

export function submittedPrinciples(values) {
  if (!Array.isArray(values) || values.length !== PRINCIPLE_COUNT) return null;
  if (values.some((v) => typeof v !== 'string' || !v.trim() || v.trim().length > PRINCIPLE_MAX_LENGTH)) return null;
  const clean = values.map((value) => value.trim().replace(/\s+/g, ' '));
  return new Set(clean.map((value) => value.toLocaleLowerCase('tr-TR'))).size === PRINCIPLE_COUNT ? clean : null;
}

export function chapterThreePending(state) {
  return Boolean(state?.chapterThreeOpening && !state.chapterThreeOpening.startedAt);
}

export function canStartChapterThree(state) {
  return Boolean(state && state.phase !== 'lobby' && !state.sessionClosing
    && !state.chapterThreeOpening && chapterNumberOf(state) === 2
    && (state.sessionClosed || chapterNumberOf({ recap: state.recap }) === 2));
}
