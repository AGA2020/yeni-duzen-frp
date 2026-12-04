// v4.55: Durum dosyası bir anlığına kilitliyse yazım kaybolmaz
// (4 Aralık: Windows yer değiştirmeyi EPERM ile düşürdü; 2 oyuncu eşitlemesi ve 1 keşif hareketi 400 aldı, .tmp dosyaları kaldı)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-atomic-'));
process.env.YD_CAMPAIGN_DIR = dir;
const { renameWithRetry } = await import('../bridge/server/store.mjs');

const locked = (times, code = 'EPERM') => {
  let n = 0;
  return (from, to) => {
    if (n++ < times) throw Object.assign(new Error('kilitli'), { code });
    fs.renameSync(from, to);
  };
};

test('kilit kısa sürerse yeniden denenir ve yazım yerine oturur', () => {
  const from = path.join(dir, 'a.tmp');
  const to = path.join(dir, 'a.json');
  fs.writeFileSync(from, '{"ok":1}');
  assert.equal(renameWithRetry(from, to, { rename: locked(2), waitMs: 1 }), 3);
  assert.equal(fs.readFileSync(to, 'utf8'), '{"ok":1}');
  assert.ok(!fs.existsSync(from));
});

test('kilit geçmezse hata yükselir ve geçici dosya ortada kalmaz', () => {
  const from = path.join(dir, 'b.tmp');
  fs.writeFileSync(from, '{}');
  assert.throws(() => renameWithRetry(from, path.join(dir, 'b.json'), { rename: locked(99, 'EBUSY'), tries: 3, waitMs: 1 }), /kilitli/);
  assert.ok(!fs.existsSync(from));
});

test('kilit dışı hata hemen yükselir', () => {
  const from = path.join(dir, 'c.tmp');
  fs.writeFileSync(from, '{}');
  let calls = 0;
  assert.throws(() => renameWithRetry(from, path.join(dir, 'c.json'), { rename: () => { calls++; throw Object.assign(new Error('yok'), { code: 'ENOENT' }); }, waitMs: 1 }));
  assert.equal(calls, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
