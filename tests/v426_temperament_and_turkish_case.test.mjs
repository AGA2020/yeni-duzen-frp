import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fallbackPolishBio, fallbackPolishMotive } from '../bridge/bio-polish.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');

describe('v4.26 Zorunlu Mizaç Seçimi & Türkçe bio-polish düzeltmesi', () => {
  test('fallbackPolishBio ve fallbackPolishMotive Türkçe "İ" harfini birleştirme noktası (U+0307) olmadan küçültür', () => {
    const bio = fallbackPolishBio({
      name: 'Berkay',
      age: 31,
      generation: 'Ara Kuşak',
      archetype: 'İstihbarat / Firari Asayiş',
      temperament: 'İdealist / Kararlı',
      bio: 'Yetimhaneden kaçtım'
    });
    const motive = fallbackPolishMotive({
      archetype: 'İstihbarat Uzmanı',
      temperament: 'İntikamcı / Acımasız',
      bio: 'Mahallemi geri alacağım'
    });

    assert.ok(!bio.includes('\u0307'), 'bio içinde bozuk U+0307 birleştirme noktası olmamalı');
    assert.ok(!motive.includes('\u0307'), 'motive içinde bozuk U+0307 birleştirme noktası olmamalı');
    assert.ok(bio.includes('idealist / kararlı'));
    assert.ok(motive.includes('intikamcı / acımasız'));
  });

  test('Lobi arayüzü karakter kilitlerken Mizaç seçimini ister ve vurgular', () => {
    const html = fs.readFileSync(path.join(ROOT, 'docs/index.html'), 'utf8');
    const events = fs.readFileSync(path.join(ROOT, 'docs/events.js'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'docs/style.css'), 'utf8');

    assert.ok(html.includes('Zorunlu · Dinamik İrade buna göre çalışır'));
    assert.ok(events.includes('nudgeMissingTemperament'));
    assert.ok(events.includes('!app.draft.temperament?.trim()'));
    assert.ok(css.includes('.temp-chips.is-missing-pulse'));
  });
});
