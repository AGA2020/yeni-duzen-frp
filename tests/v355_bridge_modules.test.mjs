// Köprü modülleri (bridge/server/*.mjs): giriş noktası ince, modüller makul boyutta, eksik içe aktarma yok.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crossModuleProblems } from './module-check.mjs';

const BRIDGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bridge');
const SERVER = path.join(BRIDGE, 'server');
const serverModules = fs.readdirSync(SERVER).filter((f) => f.endsWith('.mjs'));

test('gm-bridge.mjs yalnızca giriş noktası: tanım yok, yalnız başlatma', () => {
  const entry = fs.readFileSync(path.join(BRIDGE, 'gm-bridge.mjs'), 'utf8');
  assert.ok(entry.length < 4000, 'giriş noktası ince kalmalı; kodu bridge/server/ modüllerine koy');
  assert.doesNotMatch(entry, /^(export\s+)?(async\s+)?function\s/m, 'giriş noktasında fonksiyon tanımı olmamalı');
  assert.match(entry, /server\.listen\(/);
  for (const f of serverModules) {
    assert.doesNotMatch(fs.readFileSync(path.join(SERVER, f), 'utf8'), /from\s+['"]\.\.\/gm-bridge\.mjs['"]/, `${f} giriş noktasını içe aktarmamalı`);
  }
});

test('köprü modülleri makul boyutta', () => {
  for (const f of serverModules) {
    const size = fs.statSync(path.join(SERVER, f)).size;
    assert.ok(size < 90_000, `${f} ${Math.round(size / 1024)} KB; 90 KB'ı aşan modülü böl`);
  }
});

test('köprü modülleri arası kullanılan her ad içe aktarılmış', () => {
  assert.deepEqual(crossModuleProblems(SERVER, serverModules), []);
});
