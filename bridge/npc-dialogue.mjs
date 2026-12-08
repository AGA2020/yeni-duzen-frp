import { foldTr } from './npc-cast.mjs';

const TASK_VERB = /\b(?:ac|kapat|cevir|indir|kaldir|durdur|kes|bagla|sok|cek|kur|calistir|bosalt|kurtar|kir|gotur|tasi|kullan|topla|bul|bekle|gec|git)(?:in|un|yin|iniz|unuz|[ae]lim|yalim|[ae]rsa(?:k|niz)?|[ae]rse(?:k|niz)?|m[ae]zs[ae]k|m[ae]li(?:yiz|siniz)?)?\b/u;
const REQUIREMENT = /\b(?:gerekiyor|gerekli|lazim|zorundayiz|zorundasiniz)\b/u;
const RECALL = /\b(?:tekrar|yeniden|hatirlat\w*|neydi|hangisiydi)\b/u;
const BRIEFING = /\b(?:gorev\w*|talimat\w*|plan\w*|hedef\w*)\b/u;
const COMMON = new Set(['ama', 'ancak', 'artik', 'bile', 'biri', 'bunu', 'burada', 'buraya', 'boyle', 'daha', 'diye', 'eger', 'herkes', 'hemen', 'icin', 'kadar', 'once', 'orada', 'sadece', 'simdi', 'sonra', 'sunu', 'yine']);

function hasDirective(text) {
  return TASK_VERB.test(text) || REQUIREMENT.test(text);
}

export function isNpcTaskDialogue(text) {
  return hasDirective(foldTr(text));
}

function taskWords(text) {
  return new Set((text.match(/[a-z]{4,}/gu) || [])
    .filter((word) => !COMMON.has(word) && !hasDirective(word))
    .map((word) => word.slice(0, 4)));
}

function directions(text) {
  return text.split(/[.!?…;\n—–]+/u)
    .map((line) => line.replace(/[^a-z0-9]+/gu, ' ').trim())
    .filter(hasDirective);
}

const isDialogue = (entry) => entry?.type === 'npc' || entry?.type === 'broadcast';

/** Compare the instruction in a mixed reply, without treating its new reaction as a repeat. */
export function repeatedNpcDirection(state, entries, actions, oldestTurn) {
  if (actions.some((action) => {
    const text = foldTr(`${action?.text || ''} ${action?.speech || ''}`);
    return RECALL.test(text) && BRIEFING.test(text);
  })) return null;

  const current = new Set(entries);
  const history = (Array.isArray(state.feed) ? state.feed : []).filter((entry) =>
    isDialogue(entry) && !current.has(entry) && Number.isInteger(entry.turn) && entry.turn >= oldestTurn && entry.turn <= state.turnNumber
  ).reverse().flatMap((entry) => {
    const text = foldTr(entry.text);
    return hasDirective(text) ? [{ entry, words: taskWords(text) }] : [];
  });
  for (const entry of entries.filter(isDialogue)) {
    for (const line of directions(foldTr(entry.text))) {
      const words = [...taskWords(line)];
      const match = history.find((past) => words.filter((word) => past.words.has(word)).length >= 2);
      if (match) return { entry, previous: match.entry };
    }
  }
  return null;
}
