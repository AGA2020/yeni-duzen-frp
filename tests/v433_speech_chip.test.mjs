// v4.33 💬 Replik çipi: replik ayrı kutuda değil, ana hamle metninde tırnak içinde; köprü onu yine `speech` olarak ayrıştırır.
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { draftText, insertSpeechMarker } from '../docs/sync.js';
import { parseActionExtras } from '../bridge/writing-aid.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

describe('v4.33 💬 Replik çipi', () => {
  test('boş kutuya işaret ekler, imleç tırnakların arasında durur', () => {
    const r = insertSpeechMarker('', 0, 0);
    assert.equal(r.text, '💬 ""');
    assert.equal(r.text.slice(0, r.caret) + 'X' + r.text.slice(r.caret), '💬 "X"');
  });

  test('metnin sonuna ve ortasına boşlukları doğru koyarak ekler', () => {
    const end = insertSpeechMarker('Kapıya yaslanıyorum');
    assert.equal(end.text, 'Kapıya yaslanıyorum 💬 ""');
    assert.equal(end.caret, end.text.length - 1);

    const mid = insertSpeechMarker('Eğilip ve koşuyorum', 6, 6);
    assert.equal(mid.text, 'Eğilip 💬 "" ve koşuyorum');
    assert.equal(mid.text[mid.caret], '"');
  });

  test('seçili metni tırnağa alır; içindeki çift tırnaklar bozulmaz', () => {
    const src = 'Bağırıyorum: Yere yatın "hemen"';
    const start = src.indexOf('Yere');
    const r = insertSpeechMarker(src, start, src.length);
    assert.equal(r.text, "Bağırıyorum: 💬 \"Yere yatın 'hemen'\"");
    assert.equal(parseActionExtras(r.text).speech, "Yere yatın 'hemen'");
  });

  test('eklenen replik köprüde speech olarak ayrışır', () => {
    const { text, caret } = insertSpeechMarker('Siperden fırlıyorum');
    const typed = text.slice(0, caret) + 'Şimdi!' + text.slice(caret);
    assert.deepEqual(parseActionExtras(`${typed} [Tarz: Hızlı]`), { style: 'hızlı', speech: 'Şimdi!' });
  });

  test('eski taslaktaki ayrı replik hamle metnine eklenir, kaybolmaz', () => {
    assert.equal(draftText(null), '');
    assert.equal(draftText({ text: 'Kapıyı zorluyorum', speech: '' }), 'Kapıyı zorluyorum');
    assert.equal(draftText({ text: 'Kapıyı zorluyorum ', speech: 'Çabuk!' }), 'Kapıyı zorluyorum 💬 "Çabuk!"');
    assert.equal(draftText({ text: '', speech: 'Sadece "replik"' }), "💬 \"Sadece 'replik'\"");
  });

  test('arayüz: çip tarz satırında, ölü replik kutusu kodu kalmadı', () => {
    const html = read('docs/index.html');
    const chips = html.slice(html.indexOf('id="styleChips"'), html.indexOf('id="assistPickerWrap"'));
    assert.match(chips, /id="btnInsertSpeech"/);
    assert.doesNotMatch(html, /speechInput/);
    for (const f of ['docs/composer.js', 'docs/events.js']) assert.doesNotMatch(read(f), /speechInput/, f);
    assert.match(read('docs/events.js'), /insertSpeechIntoAction/);
    assert.doesNotMatch(read('docs/composer.js'), /tarz\/replik eklersen/);
  });
});
