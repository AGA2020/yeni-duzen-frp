// v4.55: Battlemap 3:2 üretilir ve krokiye kırpılmadan oturur
// (4 Aralık: 16:9 görsel 100×66 krokide iki yandan kırpılıyordu; "masa" işaretli yerde değildi)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeMediaRequests } from '../bridge/media-jobs.mjs';

const PROMPT = 'Komuta odası: ortada uzun harita masası, kuzey duvarında ekranlar, güneydoğuda çelik kapı, batıda dosya dolapları.';

test('battlemap oranı sabit 3:2; GM 16:9 yazsa da değişmez, sahne oranı serbest kalır', () => {
  const { jobs } = normalizeMediaRequests([
    { id: 'komuta', kind: 'battlemap', prompt: PROMPT, aspect: '16:9' },
    { id: 'kapi', kind: 'scene', prompt: PROMPT, aspect: '21:9' }
  ], { scene: { title: 'Komuta' }, tacticalMap: { title: 'Komuta' }, turnNumber: 4 });
  assert.equal(jobs[0].aspect, '3:2');
  assert.equal(jobs[1].aspect, '21:9');
});

test('kroki arka planı kırpılmaz (preserveAspectRatio="none")', () => {
  const src = fs.readFileSync(new URL('../docs/tactical-svg.js', import.meta.url), 'utf8');
  const backdrop = src.split('\n').find((l) => l.includes('tm.backdropUrl') && l.includes('<image'));
  assert.match(backdrop, /preserveAspectRatio="none"/);
});
