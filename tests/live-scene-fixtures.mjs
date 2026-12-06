export const LIVE_TEST_ENV = {
  GEMINI_API_KEY: 'fixture-live-key',
  YD_LIVE_FAKE: '1',
  NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${import.meta.url}`].filter(Boolean).join(' ')
};

export const LIVE_CARD = {
  npc: { name: 'Deneme Görevlisi', role: 'danışma' },
  situation: 'Bir ziyaretçi geldi.',
  knows: ['Ziyaretçi defteri açık.'],
  guards: [{ secret: 'KARTTA-ÖZEL', revealIf: 'Ziyaretçi kayıt numarasını söylerse' }],
  endWhen: 'Ziyaretçi ayrıldığında',
  maxMinutes: 2
};

export const NPC_OPENING = 'Ziyaretçi defteri nerede?';
export const PLAYER_LINE = 'Başvuru için geldim.';
export const NPC_SUMMARY = 'GM-ÖZETİ-YALNIZCA-PAKETTE';
export const SECOND_NPC_OPENING = 'Rafları düzenliyorum.';
export const SECOND_LIVE_CARD = {
  ...LIVE_CARD,
  npc: { name: 'Deneme Arşivcisi', role: 'arşiv' },
  situation: 'Bir oyuncu arşive uğradı.'
};

const tone = Buffer.alloc(24000 * 2);
for (let i = 0; i < tone.length / 2; i++) tone.writeInt16LE(Math.round(Math.sin(i / 9) * 7000), i * 2);
const audioPart = { inlineData: { mimeType: 'audio/pcm;rate=24000', data: tone.toString('base64') } };

class LiveTestSocket extends EventTarget {
  constructor() {
    super();
    this.readyState = 0;
    setImmediate(() => {
      this.readyState = 1;
      this.dispatchEvent(new Event('open'));
    });
  }

  server(data) {
    if (this.readyState === 1) this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(data) }));
  }

  send(raw) {
    const request = JSON.parse(raw);
    if (request.setup) {
      this.opening = JSON.stringify(request.setup.systemInstruction).includes(SECOND_LIVE_CARD.npc.name)
        ? SECOND_NPC_OPENING : NPC_OPENING;
      setImmediate(() => this.server({ setupComplete: {} }));
    } else if (request.clientContent?.turnComplete) {
      this.server({ serverContent: {
        modelTurn: { parts: [audioPart] },
        outputTranscription: { text: this.opening },
        turnComplete: true
      } });
    } else if (!this.heard && request.realtimeInput?.audio) {
      if (!Buffer.from(request.realtimeInput.audio.data, 'base64').some((byte) => byte !== 0)) return;
      this.heard = true;
      this.server({ serverContent: { inputTranscription: { text: PLAYER_LINE }, turnComplete: true } });
      if (process.env.YD_LIVE_KEEP_OPEN === '1') return;
      this.server({ toolCall: { functionCalls: [{
        id: 'fixture-end', name: 'sahneyi_bitir', args: { sebep: 'başvuru alındı', ozet: NPC_SUMMARY }
      }] } });
    } else if (this.heard && request.realtimeInput?.audioStreamEnd && process.env.YD_LIVE_KEEP_OPEN !== '1') {
      this.server({ serverContent: {
        modelTurn: { parts: [audioPart] },
        outputTranscription: { text: 'Başvurunuzu aldım.' },
        turnComplete: true
      } });
    }
  }

  close() { this.readyState = 3; }
}

if (process.env.YD_LIVE_FAKE === '1') globalThis.WebSocket = LiveTestSocket;
