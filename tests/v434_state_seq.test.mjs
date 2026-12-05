// v4.34: köprü public_state'i her yazışında artan bir stateSeq basar; Host eski damgalı durumu yok sayar.
// Hata: iki oyuncu aynı anda zar atınca GM cevabı (tur 14) Host'a SSE ile gelir, ardından zar isteğinin geç kalan
// HTTP cevabı (tur 13) onu ezer ve masa 30+ saniye bir tur geride kalırdı (tests/browser/full-table.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { isStaleState } from '../docs/sync.js';
import { baseState, makePlayer, startBridge } from './helpers.mjs';

test('isStaleState: yalnız ikisi de damgalıyken ve gelen daha eskiyse yok sayılır', () => {
  assert.equal(isStaleState({ stateSeq: 5 }, { stateSeq: 9 }), true);
  assert.equal(isStaleState({ stateSeq: 9 }, { stateSeq: 9 }), false, 'aynı durum yeniden uygulanabilir');
  assert.equal(isStaleState({ stateSeq: 10 }, { stateSeq: 9 }), false);
  assert.equal(isStaleState({}, { stateSeq: 9 }), false, 'damgasız durum (eski kayıt) kabul edilir');
  assert.equal(isStaleState({ stateSeq: 3 }, null), false, 'ilk durum kabul edilir');
  assert.equal(isStaleState({ stateSeq: 3 }, {}), false);
});

test('köprü her yazışta stateSeq\'i artırır; yeniden başlasa da kayıttaki damganın gerisine düşmez', async () => {
  const p = makePlayer('p_seq01', 'Sıra');
  const future = Date.now() + 10 * 60_000; // saat geri alınmış gibi: kayıttaki damga şimdiden ileride
  const b = await startBridge({ state: baseState({ phase: 'playing', turnNumber: 3, players: { [p.id]: p }, stateSeq: future }) });
  try {
    const s1 = await b.gmReply({ turnNumber: 4, tts: false });
    const s2 = await b.gmReply({ turnNumber: 5, tts: false });
    assert.ok(s1.stateSeq > future, `kayıttaki damganın ilerisinde başlar (${s1.stateSeq} > ${future})`);
    assert.ok(s2.stateSeq > s1.stateSeq, 'her yazışta artar');
    assert.equal(b.diskState().stateSeq, s2.stateSeq, 'diskteki ve dağıtılan durum aynı damgayı taşır');
  } finally {
    await b.stop();
  }
});
