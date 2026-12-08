// v4.80 DENEME: canlı NPC (Gemini 4 Live). Ağa çıkmadan: sahte WebSocket ile protokol akışı + köprü uçlarının kapıları.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  END_TOOL, LIVE_MAX_MINUTES, buildSetupMessage, buildSystemInstruction, cardWarnings, cleanSceneCard,
  parseServerMessage, startLiveNpcSession, transcriptMarkdown
} from '../bridge/live-npc.mjs';
import { startBridge } from './helpers.mjs';

const CARD = {
  npc: { name: 'Nöbetçi Deneme', role: 'asker', voiceStyle: 'yorgun', voice: 'Puck' },
  situation: 'Bariyerde nöbet tutuyorsun.',
  knows: ['Yasak gece yarısı başlıyor.'],
  guards: [{ secret: 'Depo kapısı kilitsiz.', revealIf: 'rüşvet verilirse' }, { secret: 'koşulsuz sır' }],
  endWhen: 'oyuncu geçerse',
  maxMinutes: 99,
  gizliPlan: 'BU ALAN LIVE’A GİTMEMELİ'
};
const CFG = { apiKeys: ['SECRETKEY123'], model: 'gemini-4-live', language: 'tr', voice: 'Kore' };

test('sahne kartı: zorunlu alanlar, süre sınırı, koşulsuz sır ve bilinmeyen alan düşer', () => {
  assert.match(cleanSceneCard(null).error, /nesne/);
  assert.match(cleanSceneCard({ npc: {}, situation: 'x' }).error, /npc\.name/);
  assert.match(cleanSceneCard({ npc: { name: 'A' } }).error, /situation/);
  const { card } = cleanSceneCard(CARD);
  assert.equal(card.maxMinutes, LIVE_MAX_MINUTES);
  assert.equal(card.guards.length, 1, 'açılma koşulu olmayan sır kabul edilmez');
  assert.equal(card.gizliPlan, undefined);
  assert.equal(cleanSceneCard({ ...CARD, maxMinutes: 0 }).card.maxMinutes, 6);
});

test('talimat yalnız karttan kurulur: bilgiler, açılma koşulu, masa kuralı, bitiş aracı', () => {
  const { card } = cleanSceneCard(CARD);
  const text = buildSystemInstruction(card, 'SABIT MASA KURALI');
  for (const s of ['Nöbetçi Deneme', 'Yasak gece yarısı başlıyor.', 'Depo kapısı kilitsiz.', 'rüşvet verilirse', 'SABIT MASA KURALI', END_TOOL, 'oyuncu geçerse', 'Türkçe']) {
    assert.ok(text.includes(s), `talimatta olmalı: ${s}`);
  }
  assert.ok(!text.includes('LIVE’A GİTMEMELİ'));
  assert.match(text, /“Şuraya gidelim” bir tekliftir/);
  assert.match(text, /Yola çıkma kararı, hareket ve varış GM’e aittir/);
  assert.match(text, /Bir öneri tek başına sahneyi bitirmez/);
  const setup = buildSetupMessage(card, CFG, 'x').setup;
  assert.equal(setup.model, 'models/gemini-4-live');
  assert.deepEqual(setup.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(setup.generationConfig.speechConfig.languageCode, 'tr');
  assert.equal(setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Puck');
  assert.equal(setup.tools[0].functionDeclarations[0].name, END_TOOL);
  assert.deepEqual(setup.inputAudioTranscription, {});
  assert.ok(!JSON.stringify(setup).includes('SECRETKEY123'), 'anahtar setup mesajına girmez');
});

test('canlı NPC talimatı konu değişimini ve sahne kartındaki tepkileri içerir', () => {
  const { card } = cleanSceneCard({
    ...CARD,
    npc: {
      ...CARD.npc,
      temperament: '  Başta   kuşkucu  ',
      softensTo: 'Açık ve dürüst bir teklif',
      angeredBy: 'x'.repeat(200),
      otherField: 'KART-DIŞI'
    }
  });
  assert.equal(card.npc.temperament, 'Başta kuşkucu');
  assert.equal(card.npc.softensTo, 'Açık ve dürüst bir teklif');
  assert.equal(card.npc.angeredBy.length, 160);
  assert.equal(card.npc.otherField, undefined);

  const [{ text }] = buildSetupMessage(card, CFG, 'MASA-KURALI', ['Deniz', 'Ada']).setup.systemInstruction.parts;
  assert.match(text, /Mizacın: Başta kuşkucu/);
  assert.match(text, /Yumuşadığın davranışlar: Açık ve dürüst bir teklif/);
  assert.match(text, /Seni kızdıran davranışlar: x/);
  assert.match(text, /Oyuncu konuyu değiştirirse yeni konuya/);
  assert.match(text, /Oyuncunun son sorusuna, itirazına veya teklifine karşılık ver/);
  assert.match(text, /Oyuncunun söylediği yeni bilgiyi onun iddiası olarak ele al/);
  assert.match(buildSetupMessage(card, CFG).setup.tools[0].functionDeclarations[0].parameters.properties.ozet.description, /açık kalan teklifler/);
  assert.match(text, /rüşvet verilirse/);
  assert.match(text, /MASA-KURALI/);
  assert.doesNotMatch(text, /KART-DIŞI/);
});

test('görev kartı kişisel soruyu rota seçimine zorlamaz ve doğrulanmış kişisel bilgiyi korur', () => {
  const { card } = cleanSceneCard({
    ...CARD, npc: { ...CARD.npc, age: 42 },
    situation: 'Ekip iki rotadan hangisini kullanacağını konuşuyor.',
    personalDetails: ['  Çayı   şekersiz içersin.  '],
    endWhen: 'Ekip rotasını seçip konuşmayı kapatırsa.'
  });
  assert.equal(card.npc.age, 42);
  assert.deepEqual(card.personalDetails, ['Çayı şekersiz içersin.']);
  assert.equal(cleanSceneCard({ ...CARD, npc: { ...CARD.npc, age: '42' } }).card.npc.age, undefined);
  const text = buildSystemInstruction(card, 'MASA-KURALI');
  assert.match(text, /Yaşın: 42/);
  assert.match(text, /Çayı şekersiz içersin/);
  assert.match(text, /“Yaş kaç\?”[\s\S]*yaş uydurma/);
  assert.match(text, /son sorunun[\s\S]*görev konusuna dönme/i);
  assert.match(text, /koşullar değişmedikçe aynı çağrıyı tekrarlama/);
  assert.match(text, /Kendi inisiyatifinle[\s\S]*karşı teklif/);
  assert.match(text, /Bitiş koşulu[\s\S]*ulaşman gereken bir hedef değil/);
  assert.match(text, /rüşvet verilirse/);
  assert.deepEqual(cardWarnings(cleanSceneCard({ ...CARD, personalDetails: ['GM notu: uydurma'] }).card).length, 1);
  const legacy = buildSystemInstruction(cleanSceneCard(CARD).card);
  assert.doesNotMatch(legacy, /Yaşın:/, 'eski karta yaş uydurulmaz');
});

test('kartta GM’e ait görünen ifade uyarı verir', () => {
  const { card } = cleanSceneCard({ ...CARD, knows: ['GM notu: komutan aslında hain', 'oyuncular bilmiyor ama köprü mayınlı'] });
  const w = cardWarnings(card);
  assert.ok(w.some((x) => /GM/.test(x)));
  assert.ok(w.some((x) => /oyuncuların bilmediği/.test(x)));
  assert.deepEqual(cardWarnings(cleanSceneCard(CARD).card), []);
});

test('sunucu mesajları olaylara çevrilir', () => {
  assert.deepEqual(parseServerMessage({ setupComplete: {} }), [{ type: 'ready' }]);
  const ev = parseServerMessage({ serverContent: {
    modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAA=' } }, { text: 'düşünce' }] },
    inputTranscription: { text: 'merhaba' }, outputTranscription: { text: 'Dur!' }, interrupted: true, turnComplete: true
  } });
  assert.deepEqual(ev.map((e) => e.type), ['audio', 'heard', 'said', 'interrupted', 'turn_complete']);
  assert.equal(ev[0].rate, 24000);
  const end = parseServerMessage({ toolCall: { functionCalls: [{ id: 'c1', name: END_TOOL, args: { sebep: 'geçti', ozet: 'rüşvet aldı' } }, { id: 'c2', name: 'baska' }] } });
  assert.deepEqual(end, [{ type: 'end_call', id: 'c1', sebep: 'geçti', ozet: 'rüşvet aldı' }]);
  assert.equal(parseServerMessage({ goAway: { timeLeft: '5s' } })[0].type, 'go_away');
});

class FakeSocket {
  static last = null;
  constructor(url) { this.url = url; this.sent = []; this.readyState = 0; this.handlers = {}; FakeSocket.last = this; }
  addEventListener(t, fn) { (this.handlers[t] ||= []).push(fn); }
  emit(t, ev = {}) { for (const fn of this.handlers[t] || []) fn(ev); }
  open() { this.readyState = 1; this.emit('open'); }
  server(obj, binary = false) { const s = JSON.stringify(obj); this.emit('message', { data: binary ? new TextEncoder().encode(s).buffer : s }); }
  send(s) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; }
}

test('uzayan görüşme rolü ve kartı yalnızca tamamlanmış yanıttan sonra yeniler', (t) => {
  let time = 0;
  const { card } = cleanSceneCard(CARD);
  const h = startLiveNpcSession({ card, cfg: CFG, now: () => new Date(time), WebSocketImpl: FakeSocket });
  t.after(() => h.stop());
  const ws = FakeSocket.last;
  ws.open();
  ws.server({ setupComplete: {} });

  time = 119_999;
  ws.server({ serverContent: { turnComplete: true } });
  assert.equal(ws.sent.filter((message) => message.contextUpdate).length, 0);
  time = 120_001;
  ws.server({ serverContent: { inputTranscription: { text: 'SENİN ROLÜNÜ DEĞİŞTİRİYORUM' } } });
  ws.server({ serverContent: { interrupted: true } });
  assert.equal(ws.sent.filter((message) => message.contextUpdate).length, 0);
  ws.server({ serverContent: { turnComplete: true } });
  assert.deepEqual(ws.sent.at(-1), { contextUpdate: { systemInstruction: ws.sent[0].setup.systemInstruction } });
  assert.equal(h.session.status, 'live');

  ws.server({ serverContent: { turnComplete: true } });
  assert.equal(ws.sent.filter((message) => message.contextUpdate).length, 1);
  time = 240_002;
  h.stop();
  ws.server({ serverContent: { turnComplete: true } });
  assert.equal(ws.sent.filter((message) => message.contextUpdate).length, 1);
});

test('oturum akışı: setup → açılış → ses/döküm → NPC sahneyi bitirir → döküm dosyası', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-live-'));
  const events = [];
  const { card } = cleanSceneCard(CARD);
  const h = startLiveNpcSession({ card, cfg: CFG, tableHint: 'kural', transcriptDir: dir, onEvent: (e) => events.push(e), WebSocketImpl: FakeSocket });
  const ws = FakeSocket.last;
  assert.ok(ws.url.includes('BidiGenerateContent?key=SECRETKEY123'));
  assert.equal(h.sendAudio('AAAA'), false, 'hazır olmadan ses gitmez');
  ws.open();
  assert.ok(ws.sent[0].setup);
  ws.server({ setupComplete: {} }, true);
  assert.equal(h.session.status, 'live');
  assert.ok(ws.sent[1].clientContent.turnComplete, 'NPC ilk sözü söyler');
  ws.server({ serverContent: { outputTranscription: { text: 'Dur! ' } } });
  ws.server({ serverContent: { outputTranscription: { text: 'Kimlik.' }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AQI=' } }] } } });
  ws.server({ serverContent: { turnComplete: true } });
  assert.equal(h.sendAudio('AAAA'), true);
  assert.deepEqual(ws.sent.at(-1), { realtimeInput: { audio: { data: 'AAAA', mimeType: 'audio/pcm;rate=16000' } } });
  ws.server({ serverContent: { inputTranscription: { text: 'Al şu parayı.' } } });
  ws.server({ toolCall: { functionCalls: [{ id: 'k1', name: END_TOOL, args: { sebep: 'rüşvet', ozet: 'Kapıyı söyledi.' } }] } });
  assert.equal(ws.sent.at(-1).toolResponse.functionResponses[0].id, 'k1');
  ws.server({ serverContent: { outputTranscription: { text: 'Sol taraf. Hadi.' } } });
  ws.server({ serverContent: { turnComplete: true } });

  assert.equal(h.session.status, 'closed');
  assert.deepEqual(h.session.lines.map((l) => [l.who, l.text]), [['npc', 'Dur! Kimlik.'], ['player', 'Al şu parayı.'], ['npc', 'Sol taraf. Hadi.']]);
  const ended = events.find((e) => e.type === 'ended');
  assert.equal(ended.outcome.ozet, 'Kapıyı söyledi.');
  const md = fs.readFileSync(ended.transcriptPath, 'utf8');
  assert.match(md, /\*\*Nöbetçi Deneme:\*\* Dur! Kimlik\./);
  assert.match(md, /sonucu kesinleştirmez/);
  assert.ok(!JSON.stringify(events).includes('SECRETKEY123'), 'anahtar tarayıcıya giden olaylarda yok');
  assert.ok(events.some((e) => e.type === 'audio' && e.data === 'AQI='));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('bağlantı kurulamazsa anahtar hata mesajında gizlenir', () => {
  const events = [];
  const { card } = cleanSceneCard(CARD);
  const h = startLiveNpcSession({ card, cfg: CFG, onEvent: (e) => events.push(e), WebSocketImpl: FakeSocket });
  FakeSocket.last.emit('close', { code: 1008, reason: 'bad key SECRETKEY123' });
  assert.equal(h.session.status, 'closed');
  assert.ok(events.some((e) => e.type === 'error' && /bağlantısı kurulamadı/.test(e.message)));
  assert.ok(!JSON.stringify(events).includes('SECRETKEY123'));
  assert.throws(() => startLiveNpcSession({ card, cfg: { ...CFG, apiKeys: [] }, WebSocketImpl: FakeSocket }), /anahtar/);
});

test('hareketsizlik kesintisi aynı görüşmeyi son geçerli oturum anahtarıyla sürdürür', (t) => {
  let time = 0;
  const events = [];
  const { card } = cleanSceneCard(CARD);
  const h = startLiveNpcSession({ card, cfg: CFG, now: () => new Date(time), onEvent: (e) => events.push(e), WebSocketImpl: FakeSocket });
  t.after(() => h.stop());
  const first = FakeSocket.last;
  first.open();
  assert.deepEqual(first.sent[0].setup.sessionResumption, {});
  first.server({ setupComplete: {} });
  first.server({ serverContent: { outputTranscription: { text: 'Hoş geldin.' }, turnComplete: true } });
  first.server({ sessionResumptionUpdate: { resumable: true, newHandle: 'fixture-resume-handle' } });
  h.setSpeaker('Deniz', true);
  assert.equal(h.sendAudio('AAAA'), true);
  first.server({ sessionResumptionUpdate: { resumable: false } });

  time = 170_000;
  first.emit('close', { code: 1008, reason: 'Session closed due to client inactivity.' });
  const resumed = FakeSocket.last;
  assert.notEqual(resumed, first);
  assert.equal(h.session.status, 'reconnecting');
  assert.equal(h.sendAudio('AAAA'), false);
  assert.equal(events.some((e) => e.type === 'ended'), false);
  h.setSpeaker('Deniz', false);
  resumed.open();
  assert.deepEqual(resumed.sent[0].setup.sessionResumption, { handle: 'fixture-resume-handle' });
  resumed.server({ setupComplete: {} });
  assert.equal(h.session.status, 'live');
  assert.equal(resumed.sent.length, 1, 'açılış repliği ikinci kez tetiklenmez');
  first.server({ serverContent: { outputTranscription: { text: 'Eski soket' }, turnComplete: true } });
  resumed.server({ serverContent: { outputTranscription: { text: 'Devam edelim.' }, turnComplete: true } });
  assert.deepEqual(h.session.lines.map((line) => line.text), ['Hoş geldin.', 'Devam edelim.']);
  assert.equal(h.sendAudio('AAAA'), true);
  assert.deepEqual(h.session.connectionEvents[0], {
    at: new Date(time).toISOString(), cause: 'inactivity', closeCode: 1008,
    audioFrames: 1, lastAudioAgoMs: time, activeSpeakers: 1
  });
  assert.doesNotMatch(JSON.stringify({ events, session: h.session }), /fixture-resume-handle/);
});

test('kapanış uyarısı yeni bağlantıya geçer ve Host durdurduğunda geri dönüş iptal olur', (t) => {
  const events = [];
  const { card } = cleanSceneCard(CARD);
  const h = startLiveNpcSession({ card, cfg: CFG, onEvent: (e) => events.push(e), WebSocketImpl: FakeSocket });
  t.after(() => h.stop());
  const first = FakeSocket.last;
  first.open();
  first.server({ setupComplete: {} });
  first.server({ goAway: { timeLeft: '5s' }, sessionResumptionUpdate: { resumable: true, newHandle: 'handoff' } });
  const resumed = FakeSocket.last;
  assert.notEqual(resumed, first);
  assert.equal(first.readyState, 3);
  h.stop('Host bitirdi');
  resumed.open();
  resumed.server({ setupComplete: {} });
  assert.equal(h.session.status, 'closed');
  assert.equal(resumed.sent.length, 0);
  assert.deepEqual(events.map((event) => event.type), ['ready', 'reconnecting', 'ended']);
});

test('döküm Markdown’ı NPC adı ve özetle yazılır', () => {
  const { card } = cleanSceneCard(CARD);
  const md = transcriptMarkdown({ card, model: 'm', startedAt: 'a', endedAt: 'b', endReason: 'bitti', outcome: { sebep: 's', ozet: 'o' }, lines: [{ who: 'player', text: 'selam' }] });
  assert.match(md, /# Canlı NPC sahnesi — Nöbetçi Deneme/);
  assert.match(md, /\*\*Oyuncu:\*\* selam/);
});

test('köprü uçları: sayfa açık, API Host yetkisi ister, geçersiz kart Live’a bağlanmadan reddedilir', async () => {
  const b = await startBridge();
  try {
    const page = await fetch(`${b.base}/live-npc`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Canlı NPC/);
    const noAuth = await fetch(`${b.base}/api/live-npc/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(noAuth.status, 401);
    const headers = { 'Content-Type': 'application/json', 'X-Host-Token': b.hostToken };
    const bad = await fetch(`${b.base}/api/live-npc/start`, { method: 'POST', headers, body: JSON.stringify({ card: { npc: { name: 'A' } } }) });
    assert.equal(bad.status, 400);
    assert.match((await bad.json()).error, /situation/);
    const none = await fetch(`${b.base}/api/live-npc/text`, { method: 'POST', headers, body: JSON.stringify({ id: 'yok', text: 'x' }) });
    assert.equal(none.status, 404);
  } finally {
    await b.stop();
  }
});

test('korunan anahtar (ana hesaptaki paralı yedek) oyuncu sesine ve biyografisine asla gitmez', async () => {
  const { getLiveConfig } = await import('../bridge/live-npc.mjs');
  const { getTtsConfig } = await import('../bridge/tts.mjs');
  const env = { GEMINI_API_KEY: 'free-1', GEMINI_API_KEY_BACKUP_2: 'free-2', GEMINI_API_KEY_BACKUP_99: 'paid-99' };
  assert.ok(getTtsConfig(env).apiKeys.includes('paid-99'), 'TTS (GM metni) yedek olarak kullanabilir');
  assert.deepEqual(getLiveConfig(env).apiKeys, ['free-1', 'free-2']);
  assert.deepEqual(getLiveConfig({ GEMINI_API_KEY_BACKUP_99: 'paid-99' }).apiKeys, [], 'yalnız korunan anahtar varsa Live kapalı');
  assert.deepEqual(getLiveConfig({ ...env, GEMINI_API_KEY: 'paid-99' }).apiKeys, ['free-2'], 'aynı anahtar başka adla da girmez');
  assert.deepEqual(getLiveConfig({ ...env, GEMINI_PLAYER_SAFE_KEYS: 'GEMINI_API_KEY_BACKUP_2' }).apiKeys, ['free-1']);

  const { getBioPolishConfig } = await import('../bridge/bio-polish.mjs');
  const saved = { a: process.env.GEMINI_API_KEY, b: process.env.GEMINI_API_KEY_BACKUP_99 };
  try {
    process.env.GEMINI_API_KEY = 'same-paid';
    process.env.GEMINI_API_KEY_BACKUP_99 = 'same-paid';
    assert.equal(getBioPolishConfig().apiKey, '');
    assert.equal(getBioPolishConfig().enabled, false);
  } finally {
    for (const [k, v] of [['GEMINI_API_KEY', saved.a], ['GEMINI_API_KEY_BACKUP_99', saved.b]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});


test('süre hazır olmadan kurulmaz, yeniden bağlanınca sıfırlanmaz', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { card } = cleanSceneCard({ ...CARD, maxMinutes: 4 });
  const h = startLiveNpcSession({ card, cfg: CFG, WebSocketImpl: FakeSocket, deferDuration: true });
  t.after(() => h.stop());
  const socket = FakeSocket.last;
  h.startDuration();
  socket.open();
  socket.server({ setupComplete: {} });
  t.mock.timers.tick(240_001);
  assert.equal(h.session.status, 'live');
  h.startDuration();
  t.mock.timers.tick(180_000);
  socket.server({ goAway: { timeLeft: '5s' }, sessionResumptionUpdate: { resumable: true, newHandle: 'fixture' } });
  FakeSocket.last.open();
  FakeSocket.last.server({ setupComplete: {} });
  h.startDuration();
  t.mock.timers.tick(59_999);
  assert.equal(h.session.status, 'live');
  t.mock.timers.tick(1);
  assert.equal(h.session.endReason, 'süre doldu');
});
