import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('v4.28: docs/assets/recap_chapter2.mp4 exists with a valid MP4 ftyp header and reasonable size', () => {
  const mp4Path = path.join(ROOT, 'docs/assets/recap_chapter2.mp4');
  assert.ok(fs.existsSync(mp4Path), 'recap_chapter2.mp4 should exist');
  const buf = fs.readFileSync(mp4Path);
  assert.ok(buf.length > 2_000_000, `expected >2MB MP4, got ${buf.length} bytes`);
  assert.equal(buf.subarray(4, 8).toString('ascii'), 'ftyp', 'must have valid MP4 ftyp box');
});

test('v4.28: Recap video player and Watch Party P2P sync are wired across intro, host-tools, events, and session', () => {
  const introJs = fs.readFileSync(path.join(ROOT, 'docs/intro.js'), 'utf8');
  const hostToolsJs = fs.readFileSync(path.join(ROOT, 'docs/host-tools.js'), 'utf8');
  const eventsJs = fs.readFileSync(path.join(ROOT, 'docs/events.js'), 'utf8');
  const sessionJs = fs.readFileSync(path.join(ROOT, 'docs/session.js'), 'utf8');

  assert.match(introJs, /RECAP_CH2_SRC\s*=\s*'assets\/recap_chapter2\.mp4/);
  assert.match(introJs, /export function openRecapVideoSequence/);
  assert.match(introJs, /export function hostStartWatchPartyVideo/);
  assert.match(introJs, /watch_party_video/);
  assert.match(hostToolsJs, /data-play-recap-video="recap_ch2"/);
  assert.match(hostToolsJs, /data-watch-party-video="recap_ch2"/);
  assert.match(eventsJs, /hostStartWatchPartyVideo/);
  assert.match(eventsJs, /openRecapVideoSequence/);
  assert.match(sessionJs, /msg\.type === 'watch_party_video'/);
});
