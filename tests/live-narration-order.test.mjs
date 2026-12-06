import test from 'node:test';
import assert from 'node:assert/strict';
import { narrationBlocked } from '../docs/client-rules.js';
import {
  cleanLiveScene, hasUnplayedTurnAudio, isMyLiveSceneActive, isTtsPendingForScene, liveBandModel, liveNarrationBusy
} from '../docs/live-scene-rules.js';
import { restoreLiveSceneOffer } from '../bridge/server/live-scene.mjs';

const TABLE_OFFER = {
  id: 'ls_1',
  npcName: 'Suna Kaya',
  npcRole: 'komutan',
  status: 'offered',
  offeredTurn: 33,
  maxMinutes: 4
};

const CAMP_OFFER = {
  id: 'ls_camp',
  npcName: 'Arşivci',
  npcRole: 'arşiv',
  status: 'offered',
  offeredTurn: 12,
  participantIds: []
};

test('cleanLiveScene offeredTurn alanını korur', () => {
  assert.equal(cleanLiveScene(TABLE_OFFER).offeredTurn, 33);
  assert.equal(cleanLiveScene({ ...TABLE_OFFER, offeredTurn: undefined }).offeredTurn, 0);
});

test('liveNarrationBusy: anlatıcı çalarken ya da beklenirken canlı konuşmayı bekletir', () => {
  assert.equal(liveNarrationBusy({ ttsEnabled: true, narrationPlaying: true }), true);
  assert.equal(liveNarrationBusy({ ttsEnabled: false, narrationPlaying: true }), true);
  assert.equal(liveNarrationBusy({ ttsEnabled: true, ttsPending: true }), true);
  assert.equal(liveNarrationBusy({ ttsEnabled: true, audioCuePending: true }), true);
  assert.equal(liveNarrationBusy({ ttsEnabled: true, unplayedTurnAudio: true }), true);
  assert.equal(liveNarrationBusy({ ttsEnabled: false, ttsPending: true, audioCuePending: true, unplayedTurnAudio: true }), false);
  assert.equal(liveNarrationBusy({ ttsEnabled: true }), false);
});

test('isTtsPendingForScene ve hasUnplayedTurnAudio yalnız ilgili turun çalınmamış sesini izler', () => {
  const state = {
    turnNumber: 33,
    ttsPending: { turn: 33, entryId: 'e33' },
    feed: [
      { id: 'e32', turn: 32, audioUrl: '/media/t32.wav' },
      { id: 'e33', turn: 33, audioUrl: '/media/t33.wav' }
    ]
  };
  assert.equal(isTtsPendingForScene(state, TABLE_OFFER), true);
  assert.equal(isTtsPendingForScene({ ...state, ttsPending: { turn: 32, entryId: 'e32' } }, TABLE_OFFER), false);
  assert.equal(isTtsPendingForScene({ ...state, ttsPending: undefined }, TABLE_OFFER), false);

  assert.equal(hasUnplayedTurnAudio(state, new Set(['e32']), 33), true);
  assert.equal(hasUnplayedTurnAudio(state, new Set(['e32', 'e33']), 33), false);
  assert.equal(hasUnplayedTurnAudio({ turnNumber: 33, feed: [{ id: 'e32', turn: 32, audioUrl: '/media/t32.wav' }] }, new Set(), 33), false);
});

test('isMyLiveSceneActive ve narrationBlocked canlı konuşma sürerken anlatıcıyı engeller', () => {
  assert.equal(isMyLiveSceneActive({ liveScene: TABLE_OFFER }, 'p1'), false);
  assert.equal(isMyLiveSceneActive({ liveScene: { ...TABLE_OFFER, status: 'live' } }, 'p1'), true);
  assert.equal(isMyLiveSceneActive({ liveScenes: [{ ...CAMP_OFFER, status: 'live', participantIds: ['p2'] }] }, 'p1'), false);
  assert.equal(isMyLiveSceneActive({ liveScenes: [{ ...CAMP_OFFER, status: 'live', participantIds: ['p1'] }] }, 'p1'), true);

  assert.equal(narrationBlocked({ liveActive: true }), true);
  assert.equal(narrationBlocked({ liveActive: false }), false);
});

test('liveBandModel anlatıcı konuşurken başlatma ve katılımı sıraya bırakır', () => {
  const hostWaiting = liveBandModel(TABLE_OFFER, { role: 'host', playerId: 'p1', bridgeOk: true, waitingForNarration: true });
  assert.equal(hostWaiting.canStart, false);
  assert.equal(hostWaiting.canQueueStart, true);
  assert.equal(hostWaiting.canCancelQueue, false);
  assert.equal(hostWaiting.canCancel, true);
  assert.match(hostWaiting.hint, /Anlatıcı konuşuyor/);

  const hostQueued = liveBandModel(TABLE_OFFER, { role: 'host', playerId: 'p1', bridgeOk: true, waitingForNarration: true, startQueued: true });
  assert.equal(hostQueued.canStart, false);
  assert.equal(hostQueued.canQueueStart, false);
  assert.equal(hostQueued.canCancelQueue, true);
  assert.match(hostQueued.hint, /kendiliğinden başlayacak/);

  const clientWaiting = liveBandModel(TABLE_OFFER, { role: 'client', playerId: 'p2', waitingForNarration: true });
  assert.equal(clientWaiting.canStart, false);
  assert.equal(clientWaiting.canQueueStart, false);
  assert.match(clientWaiting.hint, /Anlatım bitince/);

  const campWaiting = liveBandModel(CAMP_OFFER, { role: 'client', playerId: 'p2', waitingForNarration: true });
  assert.equal(campWaiting.canJoin, false);
  assert.match(campWaiting.hint, /Anlatım bitince/);

  const campReady = liveBandModel(CAMP_OFFER, { role: 'client', playerId: 'p2', waitingForNarration: false });
  assert.equal(campReady.canJoin, true);
});

test('restoreLiveSceneOffer yarım kalan ttsPending işaretini temizler', () => {
  const state = { ttsPending: { turn: 33, entryId: 'e33' } };
  assert.equal(restoreLiveSceneOffer(state), true);
  assert.equal(state.ttsPending, undefined);
});
