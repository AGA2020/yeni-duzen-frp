import test from 'node:test';
import assert from 'node:assert/strict';
import { fallbackPolishBio, polishCharacterBio } from '../bridge/bio-polish.mjs';
import { startBridge } from './helpers.mjs';

test('fallbackPolishBio: oyuncunun yazdığı taslağı koruyup Sektör 04 lore\'una yerleştirir', () => {
  const out = fallbackPolishBio({
    name: 'Berkay',
    age: 31,
    generation: 'Ara Kuşak (25–34)',
    archetype: 'Eski Asker / Nişancı',
    bio: 'Canı istedi'
  });
  assert.match(out, /Canı istedi/);
  assert.match(out, /Berkay/);
  assert.match(out, /Sektör 04/);
});

test('polishCharacterBio: boş biyografiyi reddeder, çevrimdışı modda temiz yedek döner', async () => {
  const empty = await polishCharacterBio({ bio: '   ' });
  assert.equal(empty.ok, false);

  const prev = process.env.YD_DISABLE_AI;
  process.env.YD_DISABLE_AI = '1';
  try {
    const res = await polishCharacterBio({
      name: 'Rüzgar',
      age: 21,
      generation: 'İşgal Çocuğu (18–24)',
      archetype: 'Teknisyen / Hacker',
      bio: 'Eskiden hackerlık yapardım'
    });
    assert.equal(res.ok, true);
    assert.equal(res.source, 'fallback');
    assert.match(res.bio, /Eskiden hackerlık yapardım/);
    assert.ok(typeof res.motive === 'string' && res.motive.length > 10, 'amaç da lore\'a uyarlanmalı');

    const motiveOnly = await polishCharacterBio({
      name: 'Kaan',
      age: 29,
      generation: 'Ara Kuşak (25–34)',
      archetype: 'Eski Asker / Nişancı',
      motive: 'Kardeşimi kurtarmak'
    });
    assert.equal(motiveOnly.ok, true);
    assert.match(motiveOnly.motive, /Kardeşimi kurtarmak/);
    assert.match(motiveOnly.bio, /Kardeşimi kurtarmak/);
  } finally {
    if (prev === undefined) delete process.env.YD_DISABLE_AI;
    else process.env.YD_DISABLE_AI = prev;
  }
});

test('POST /api/polish-bio köprü ucu çalışır ve boş metni 400 ile reddeder', async () => {
  const b = await startBridge();
  try {
    const bad = await b.post('/api/polish-bio', { bio: '' });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.ok, false);

    const good = await b.post('/api/polish-bio', {
      name: 'Berkay',
      age: 31,
      generation: 'Ara Kuşak (25–34)',
      archetype: 'Eski Asker / Nişancı',
      bio: 'Canı istedi'
    });
    assert.equal(good.status, 200);
    assert.equal(good.json.ok, true);
    assert.match(good.json.bio, /Canı istedi/);
  } finally {
    await b.stop();
  }
});
