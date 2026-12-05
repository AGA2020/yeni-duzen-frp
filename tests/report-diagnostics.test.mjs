// v4.55: Oturum raporunun teknik.json'u köprü teşhislerini oturumun başından alır
// (4 Aralık: kayan pencere son 200 olayı tutuyordu, gecenin başındaki kota hataları rapora girmedi)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { diagnosticsSince } from '../bridge/session-report.mjs';

test('sona eklenen günlükten son rapordan bu yana tüm olaylar; yoksa kayan pencere', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-diag-'));
  try {
    fs.writeFileSync(path.join(dir, 'host_diagnostics.json'), JSON.stringify([{ event: 'son' }]));
    assert.deepEqual(diagnosticsSince(dir).events, [{ event: 'son' }]);
    const lines = Array.from({ length: 250 }, (_, i) => JSON.stringify({ event: `e${i}` })).join('\n') + '\n';
    fs.writeFileSync(path.join(dir, 'host_diagnostics.jsonl'), lines + '{"yarım');
    const first = diagnosticsSince(dir);
    assert.equal(first.events.length, 250, '200 sınırı yok');
    assert.equal(first.events[0].event, 'e0', 'oturumun başı dahil');
    fs.appendFileSync(path.join(dir, 'host_diagnostics.jsonl'), '"}\n{"event":"yeni"}\n');
    const next = diagnosticsSince(dir, Buffer.byteLength(lines));
    assert.deepEqual(next.events, [{ event: 'yeni' }], 'önceki rapordakiler tekrar girmez, bozuk satır atlanır');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
