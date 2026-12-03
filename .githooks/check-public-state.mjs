// Herkese açık depoya yalnızca TEMİZ (Tur 0, lobi, oyuncusuz) campaign/public_state.json girer.
// Canlı oyun kaydı oyuncu adlarını, hikâyenin gidişatını ve köprünün tarayıcıya hiç göndermediği GM alanlarını
// (writingMemory, gmBriefState…) taşır. Kullanım: dosya içeriği stdin'den okunur, temiz değilse çıkış kodu 1.
//   git show :campaign/public_state.json | node .githooks/check-public-state.mjs   (pre-commit)
//   node .githooks/check-public-state.mjs < campaign/public_state.json             (CI)
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', () => {
  let state;
  try {
    state = JSON.parse(input.replace(/^﻿/, ''));
  } catch {
    console.error('campaign/public_state.json geçerli JSON değil.');
    process.exit(1);
  }
  const problems = [];
  if ((state.turnNumber || 0) !== 0) problems.push(`turnNumber ${state.turnNumber} (0 olmalı)`);
  if (state.phase && state.phase !== 'lobby') problems.push(`phase "${state.phase}" ("lobby" olmalı)`);
  const players = Object.keys(state.players || {}).length;
  if (players) problems.push(`${players} oyuncu kayıtlı (boş olmalı)`);
  for (const key of ['writingMemory', 'gmBriefState', 'turnSubmissions', 'gmSessionId']) {
    if (state[key] !== undefined && state[key] !== null) problems.push(`GM/canlı oyun alanı "${key}" var`);
  }
  if (problems.length) {
    console.error([
      '⛔ campaign/public_state.json canlı oyun kaydı gibi görünüyor; herkese açık depoya girmemeli:',
      ...problems.map((p) => `   - ${p}`),
      'Bu commit\'ten çıkar:  git restore --staged campaign/public_state.json',
      '(Oyun kaydı yerelde kalır; kalıcı yedek için Host › 💾 Kayıtlar.)'
    ].join('\n'));
    process.exit(1);
  }
});
