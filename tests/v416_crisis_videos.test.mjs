import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CRISIS_CLIPS = [
  'crisis_blackout_lockdown.mp4',
  'crisis_drone_swarm.mp4',
  'crisis_tunnel_escape.mp4',
  'crisis_armored_raid.mp4',
  'crisis_orbital_dropship.mp4'
];

test('v4.16 all 5 modular crisis MP4 clips exist in docs/assets with valid MP4 headers and are documented in HARITA_MEDYA.md', () => {
  const proto = fs.readFileSync(path.join(ROOT, 'protokol', 'HARITA_MEDYA.md'), 'utf8');
  for (const name of CRISIS_CLIPS) {
    const fp = path.join(ROOT, 'docs', 'assets', name);
    assert.ok(fs.existsSync(fp), `Missing crisis clip: ${name}`);
    const stat = fs.statSync(fp);
    assert.ok(stat.size > 1_000_000, `Crisis clip unexpectedly small (${stat.size} bytes): ${name}`);
    const fd = fs.openSync(fp, 'r');
    const hdr = Buffer.alloc(16);
    fs.readSync(fd, hdr, 0, 16, 0);
    fs.closeSync(fd);
    assert.equal(hdr.subarray(4, 8).toString('ascii'), 'ftyp', `Invalid MP4 header in ${name}`);
    assert.ok(proto.includes(`assets/${name}`), `HARITA_MEDYA.md missing assets/${name}`);
  }
});
