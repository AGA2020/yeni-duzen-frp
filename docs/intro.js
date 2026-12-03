// Sinematik giriş
// (docs/app.js'ten bölündü; ortak durum: state.js › app, DOM yardımcıları: dom.js)
import { $ } from './dom.js';
import { tryAutoPlayLatestNarration } from './p2p-media.js';
import { audio } from './state.js';

// ================= 56s NARRATED CINEMATIC INTRO & LOG EXPORT =================
export const INTRO_MASTER_SRC = 'assets/intro_chapter1.mp4?v=4.25';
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
    start: 26.3,
    kicker: 'ZORUNLU YAYIN · ARAÇ RADYOSU',
    title: 'Chairman Henrik Solberg',
    subtitle: 'Solberg (Radyo): "Yeni Düzen güvencenizdir. Kontrol noktalarında asayiş devriyelerine—"'
  },
  {
    start: 29.8,
    kicker: 'SEKTÖR 04 · MAREK\'İN MİNİBÜSÜ',
    title: 'Üçüncü Bulvar\'a Giriş',
    subtitle: 'Marek: "Radyoyu kapattım, bu herifin sesine daha fazla dayanamam. Dinleyin ekip… Üçüncü Bulvar\'a giriyoruz. Ara sokak kapalı, kontrol noktasından geçmek zorundayız."'
  },
  {
    start: 41.3,
    kicker: '3. BULVAR · KONTROL NOKTASI',
    title: 'Barikat Göründü — Plan Ne?',
    subtitle: 'Marek: "Üstünüzde silah yok, sivil örtüdeyiz; kimse erken davranmasın. Taramayı atlatırsak yeraltı hattı üç sokak ileride. Hazır olun… barikat göründü. Plan ne?"'
  }
];
export let introIdx = 0;

export function syncIntroOverlays() {
  const vid = $('introVideo');
  if (!vid) return;
  const t = Number(vid.currentTime || 0);
  const dur = Number(vid.duration || 57);
  let idx = 0;
  for (let i = INTRO_CHAPTERS.length - 1; i >= 0; i--) {
    if (t >= INTRO_CHAPTERS[i].start) {
      idx = i;
      break;
    }
  }
  introIdx = idx;
  const ch = INTRO_CHAPTERS[idx];
  if ($('introStepBadge')) $('introStepBadge').textContent = `BÖLÜM 1 İNTRO · ${idx + 1}/${INTRO_CHAPTERS.length}`;
  if ($('introCapKicker')) $('introCapKicker').textContent = ch.kicker;
  if ($('introCapTitle')) $('introCapTitle').textContent = ch.title;
  if ($('introSubtitle')) $('introSubtitle').textContent = t >= 0.4 && t < dur - 0.8 ? ch.subtitle : '';
  if ($('btnIntroNext')) $('btnIntroNext').textContent = idx < INTRO_CHAPTERS.length - 1 ? '⏭️ Sonraki Plan' : '▶ Oyuna Geç';
  if ($('introProgressFill') && dur > 0) {
    $('introProgressFill').style.width = `${Math.min(100, Math.max(0, (t / dur) * 100)).toFixed(1)}%`;
  }
}

export function jumpIntroNextChapter() {
  const vid = $('introVideo');
  if (!vid || introIdx >= INTRO_CHAPTERS.length - 1) {
    closeIntroSequence();
    return;
  }
  const next = INTRO_CHAPTERS[introIdx + 1];
  try {
    vid.currentTime = next.start + 0.05;
  } catch { /* ignore */ }
  syncIntroOverlays();
}

export function openIntroSequence(autoTriggered = false) {
  const overlay = $('introOverlay');
  const vid = $('introVideo');
  if (!overlay || !vid) return;
  audio.stopNarration();
  try { sessionStorage.setItem('yd_intro_played', '1'); } catch { /* ignore */ }
  try { $('stageVideo')?.pause(); } catch { /* ignore */ }
  overlay.classList.remove('hidden');
  // Unmuted when explicitly clicked; muted on auto-start if browser blocks autoplay with audio
  vid.muted = Boolean(autoTriggered);
  $('btnIntroMute').textContent = vid.muted ? '🔇 Ses Kapalı (Aç)' : '🔊 Ses Açık';
  introIdx = 0;
  vid.src = INTRO_MASTER_SRC;
  try { vid.load(); } catch { /* ignore */ }
  try { vid.currentTime = 0; } catch { /* ignore */ }
  audio.applyVideoVolumes();
  syncIntroOverlays();
  const playPromise = vid.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => {
      vid.muted = true;
      $('btnIntroMute').textContent = '🔇 Ses Kapalı (Aç)';
      vid.play().catch(() => {});
    });
  }
}

export function closeIntroSequence() {
  const overlay = $('introOverlay');
  const vid = $('introVideo');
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
