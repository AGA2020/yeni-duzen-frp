// Sinematik giriş & Bölüm 2 "Önceki Bölümde..." Watch Party oynatıcısı
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $, showToast } from './dom.js';
import { safeSend, tryAutoPlayLatestNarration } from './p2p-media.js';
import { app, audio } from './state.js';

// ================= 56s NARRATED CINEMATIC INTRO & RECAP VIDEO =================
export const INTRO_MASTER_SRC = 'assets/intro_chapter1.mp4?v=4.27';
export const INTRO_CHAPTERS = [
  {
    start: 0.0,
    kicker: 'İŞGALİN 20. YILI · YÖRÜNGE',
    title: 'Gökyüzündeki Gölge',
    subtitle: 'Yirmi yıl önce gökyüzü bir daha açılmamak üzere kapandı. Gelmeleri bir gece sürdü… insanlığın diz çökmesi üç gün.'
  },
  {
    start: 13.2,
    kicker: 'SEKTÖR 04 · SOKAK DÜZENİ',
    title: 'Uzaylı Gözetmenler ve Asayiş',
    subtitle: 'Sokakları insan işbirlikçilere, gökyüzünü dronlara bıraktılar. Ama her kontrol noktasının arkasında, soğuk gözleri hâlâ üzerimizde.'
  },
  {
    start: 26.2,
    kicker: 'ZORUNLU YAYIN · ARAÇ RADYOSU',
    title: 'Chairman Henrik Solberg',
    subtitle: 'Solberg (Radyo): "Yeni Düzen güvencenizdir. Kontrol noktalarında asayiş devriyelerine—"'
  },
  {
    start: 30.6,
    kicker: 'SEKTÖR 04 · MAREK\'İN MİNİBÜSÜ',
    title: 'Üçüncü Bulvar\'a Giriş',
    subtitle: 'Marek: "Radyoyu kapattım, bu herifin sesine daha fazla dayanamam. Dinleyin ekip… Üçüncü Bulvar\'a giriyoruz. Ara sokak kapalı, kontrol noktasından geçmek zorundayız."'
  },
  {
    start: 42.4,
    kicker: '3. BULVAR · KONTROL NOKTASI',
    title: 'Barikat Göründü — Plan Ne?',
    subtitle: 'Marek: "Üstünüzde silah yok, sivil örtüdeyiz; kimse erken davranmasın. Taramayı atlatırsak yeraltı hattı üç sokak ileride. Hazır olun… barikat göründü. Plan ne?"'
  }
];

export const RECAP_CH2_SRC = 'assets/recap_chapter2.mp4?v=4.28';
export const INTRO_CH3_SRC = 'assets/intro_chapter3.mp4';
export const INTRO_CH4_SRC = 'assets/intro_chapter4.mp4?v=5.3';
export const RECAP_CH2_CHAPTERS = [
  {
    start: 0.0,
    kicker: 'BÖLÜM 1\'DE YAŞANANLAR · SEKTÖR 04 → İSTASYON 9',
    title: 'Sağanak Altında Kaçış & Sızıntı',
    subtitle: 'Sektör Sıfır Dört… Sağanak yağmur altında beş direnişçi, tarama dronlarının ve kontrol noktasının arasından sıyrılıp yeraltı sığınağı İstasyon Dokuz\'a ulaştı — içerideki sızıntıyı buldu.'
  },
  {
    start: 14.55,
    kicker: 'KUZEY VİYADÜĞÜ PUSU · 16 GENÇ KURTARILDI',
    title: 'Konvoy Pususu & Plazma Kilidi',
    subtitle: 'Kuzey Viyadüğü\'nde kurulan gece pususuyla zırhlı sevkiyat konvoyu durduruldu. Sıfır kayıpla on altı genç kurtarıldı, Subay Kael esir alındı, uzaylı plazma tüfeğinin kilidi kırıldı.'
  },
  {
    start: 29.10,
    kicker: 'BÖLÜM 2: ŞAFAK KARARTMASI · SOLUK CEPHE GERÇEĞİ',
    title: 'Gözetmen & Kırsaldan Gelen Sinyal',
    subtitle: 'Ama şifreli tablet acı gerçeği açtı: gençler dış sınırdaki Soluk Cephe\'ye sürülüyordu. Şimdi şafak karartması başladı… kulede bir Gözetmen bekliyor, kırsaldan ise umut veren bir telsiz sesi yükseliyor.'
  }
];

export let introIdx = 0;
let chapterThreeCleanup = null;
let activeSequence = {
  badgePrefix: 'BÖLÜM 1 İNTRO',
  src: INTRO_MASTER_SRC,
  chapters: INTRO_CHAPTERS,
  defaultDur: 56
};

export function syncIntroOverlays() {
  const vid = $('introVideo');
  if (!vid) return;
  const chapters = activeSequence.chapters || INTRO_CHAPTERS;
  const t = Number(vid.currentTime || 0);
  const dur = Number(vid.duration || activeSequence.defaultDur || 56);
  let idx = 0;
  for (let i = chapters.length - 1; i >= 0; i--) {
    if (t >= chapters[i].start) {
      idx = i;
      break;
    }
  }
  introIdx = idx;
  const ch = chapters[idx];
  if ($('introStepBadge')) $('introStepBadge').textContent = `${activeSequence.badgePrefix} · ${idx + 1}/${chapters.length}`;
  if ($('introCapKicker')) $('introCapKicker').textContent = ch.kicker;
  if ($('introCapTitle')) $('introCapTitle').textContent = ch.title;
  if ($('introSubtitle')) $('introSubtitle').textContent = t >= 0.35 && t < dur - 0.65 ? ch.subtitle : '';
  if ($('btnIntroNext')) $('btnIntroNext').textContent = idx < chapters.length - 1 ? '⏭️ Sonraki Plan' : '▶ Oyuna Geç';
  if ($('introProgressFill') && dur > 0) {
    $('introProgressFill').style.width = `${Math.min(100, Math.max(0, (t / dur) * 100)).toFixed(1)}%`;
  }
}

export function jumpIntroNextChapter() {
  const vid = $('introVideo');
  const chapters = activeSequence.chapters || INTRO_CHAPTERS;
  if (!vid || introIdx >= chapters.length - 1) {
    closeIntroSequence();
    return;
  }
  const next = chapters[introIdx + 1];
  try {
    vid.currentTime = next.start + 0.05;
  } catch { /* ignore */ }
  syncIntroOverlays();
}

function launchCinemaOverlay(seq, autoTriggered = false) {
  const overlay = $('introOverlay');
  const vid = $('introVideo');
  if (!overlay || !vid) return;
  activeSequence = seq;
  audio.stopNarration();
  try { $('stageVideo')?.pause(); } catch { /* ignore */ }
  $('introCapTitle')?.closest('.intro-caption')?.classList.toggle('hidden', Boolean(seq.embeddedTitles));
  overlay.classList.remove('hidden');
  // Unmuted when explicitly clicked; muted on auto-start if browser blocks autoplay with audio
  vid.muted = Boolean(autoTriggered);
  if ($('btnIntroMute')) $('btnIntroMute').textContent = vid.muted ? '🔇 Ses Kapalı (Aç)' : '🔊 Ses Açık';
  introIdx = 0;
  vid.src = seq.src;
  try { vid.load(); } catch { /* ignore */ }
  try { vid.currentTime = 0; } catch { /* ignore */ }
  audio.applyVideoVolumes();
  syncIntroOverlays();
  const playPromise = vid.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      vid.muted = true;
      if ($('btnIntroMute')) $('btnIntroMute').textContent = '🔇 Ses Kapalı (Aç)';
      vid.play().catch(() => {});
    });
  }
}

export function openIntroSequence(autoTriggered = false) {
  try { sessionStorage.setItem('yd_intro_played', '1'); } catch { /* ignore */ }
  launchCinemaOverlay({
    badgePrefix: 'BÖLÜM 1 İNTRO',
    src: INTRO_MASTER_SRC,
    chapters: INTRO_CHAPTERS,
    defaultDur: 56
  }, autoTriggered);
}

export function openRecapVideoSequence({ autoTriggered = false, src = RECAP_CH2_SRC } = {}) {
  launchCinemaOverlay({
    badgePrefix: 'ÖNCEKİ BÖLÜMDE',
    src: src || RECAP_CH2_SRC,
    chapters: RECAP_CH2_CHAPTERS,
    defaultDur: 47.4
  }, autoTriggered);
}

export function openSessionIntro(mode) {
  if (mode === 'intro_ch1') return openIntroSequence(false);
  if (mode === 'intro_ch4') {
    return launchCinemaOverlay({
      badgePrefix: 'BÖLÜM 4 İNTRO',
      src: INTRO_CH4_SRC,
      chapters: [0, 15, 30, 45, 60].map((start) => ({ start, kicker: '', title: '', subtitle: '' })),
      defaultDur: 82.5,
      embeddedTitles: true
    });
  }
  return openRecapVideoSequence({ autoTriggered: false });
}

export function openChapterThreeSequence(startedAt) {
  const video = $('introVideo');
  const title = $('introChapterThreeTitle');
  title.classList.remove('hidden');
  $('introOverlay').dataset.chapterThree = 'true';
  const listeners = new AbortController();
  const options = { once: true, signal: listeners.signal };
  let titleTimer;
  const fallback = () => {
    if (titleTimer) return;
    clearTimeout(loadTimer);
    listeners.abort();
    video.pause();
    video.removeAttribute('src');
    title.classList.remove('hidden');
    titleTimer = setTimeout(closeIntroSequence, 2400);
  };
  const loadTimer = setTimeout(fallback, 5000);
  video.addEventListener('error', fallback, options);
  video.addEventListener('playing', () => {
    clearTimeout(loadTimer);
    title.classList.add('hidden');
    if (Number.isFinite(video.duration)) {
      const elapsed = Math.max(0, (Date.now() - startedAt) / 1000);
      if (elapsed > 0.5 && elapsed < video.duration - 0.25) video.currentTime = elapsed;
    }
  }, options);
  chapterThreeCleanup = () => {
    listeners.abort();
    clearTimeout(loadTimer);
    clearTimeout(titleTimer);
    title.classList.add('hidden');
    delete $('introOverlay').dataset.chapterThree;
    $('gameScreen').inert = false;
  };
  launchCinemaOverlay({
    badgePrefix: 'BÖLÜM 3 İNTRO',
    src: INTRO_CH3_SRC,
    chapters: [{ start: 0, kicker: '', title: '', subtitle: '' }],
    defaultDur: 1
  });
  $('btnIntroNext').focus();
}

export function hostStartWatchPartyVideo(mode = 'recap_ch2') {
  if (app.role !== 'host') {
    openRecapVideoSequence({ autoTriggered: false });
    return;
  }
  let sentCount = 0;
  for (const conn of app.clientConns.values()) {
    if (conn?.open && safeSend(conn, { type: 'watch_party_video', mode, startedAt: Date.now() })) {
      sentCount++;
    }
  }
  const startLocal = () => openSessionIntro(mode);
  if (sentCount > 0) {
    showToast(`📺 Watch Party başladı — ${sentCount + 1} ekranda eşzamanlı oynuyor!`);
    setTimeout(startLocal, 140);
  } else {
    startLocal();
  }
}

export function closeIntroSequence() {
  const overlay = $('introOverlay');
  const vid = $('introVideo');
  chapterThreeCleanup?.();
  chapterThreeCleanup = null;
  if (vid) {
    try { vid.pause(); } catch { /* ignore */ }
    vid.removeAttribute('src');
  }
  overlay?.classList.add('hidden');
  const stageVid = $('stageVideo');
  if (stageVid && !stageVid.classList.contains('hidden')) {
    stageVid.play().catch(() => {});
  }
  tryAutoPlayLatestNarration();
}
