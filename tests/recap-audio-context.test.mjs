import assert from 'node:assert/strict';
import test from 'node:test';
import { canPlayRequestedAudio } from '../docs/client-rules.js';
import { mergeRecap, recapAudioMatches } from '../bridge/server/apply-reply.mjs';
import { baseState, startBridge } from './helpers.mjs';

const old = { title: 'Eski', summary: 'Eski özet.', audioUrl: '/media/old.ogg', updatedAt: 'before' };

test('değişen özet eski sesi taşımıyor; açık ses veya null uygulanıyor', async (t) => {
  const bridge = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 73, recap: old }) });
  t.after(() => bridge.stop());
  let state = await bridge.gmReply({ recapPatch: { title: 'Başlık' } });
  assert.equal(state.recap.audioUrl, old.audioUrl);
  state = await bridge.gmReply({ recapPatch: { summary: 'Yeni özet.', speak: true } });
  assert.equal(state.recap.summary, 'Yeni özet.');
  assert.equal(state.recap.audioUrl, null);
  state = await bridge.gmReply({ recapPatch: { audioUrl: '/media/new.ogg' } });
  assert.equal(state.recap.audioUrl, '/media/new.ogg');
  state = await bridge.gmReply({ recapPatch: { audioUrl: null } });
  assert.equal(state.recap.audioUrl, null);
});

test('başlık değişse de eşleşen bekleyen ses geçerli; eski metin, oturum ve ezilen ses değil', () => {
  const newSummary = 'Yeni özet.';
  const pending = { sessionId: 'sid', summary: newSummary };
  const first = mergeRecap(old, { summary: newSummary }, 73, 'first');
  const renamed = mergeRecap(first, { title: 'Başlık' }, 73, 'second');
  assert.notEqual(first.updatedAt, renamed.updatedAt);
  assert.equal(recapAudioMatches({ gmSessionId: 'sid', recap: renamed }, pending), true);
  const changed = mergeRecap(renamed, { summary: 'Başka özet.' }, 74, 'third');
  assert.equal(recapAudioMatches({ gmSessionId: 'sid', recap: changed }, pending), false);
  assert.equal(recapAudioMatches({ gmSessionId: 'other', recap: renamed }, pending), false);
  const manual = mergeRecap(renamed, { audioUrl: '/media/manual.ogg' }, 74, 'fourth');
  assert.equal(recapAudioMatches({ gmSessionId: 'sid', recap: manual }, pending), false);
});

test('geciken misafir indirmesi yalnız hâlâ güncel olan özeti oynatır', () => {
  assert.equal(canPlayRequestedAudio('__recap__', '/media/old.ogg', null), false);
  assert.equal(canPlayRequestedAudio('__recap__', '/media/old.ogg', '/media/current.ogg'), false);
  assert.equal(canPlayRequestedAudio('__recap__', '/media/current.ogg', '/media/current.ogg'), true);
  assert.equal(canPlayRequestedAudio('turn_narration', '/media/turn.ogg', null), true);
});
