import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { playerSafeKeys } from './tts.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return {};
  const out = {};
  for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

export function getBioPolishConfig() {
  const fileEnv = loadDotEnv();
  const apiKey = (process.env.GEMINI_API_KEY || fileEnv.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_TEXT_MODEL || fileEnv.GEMINI_TEXT_MODEL || 'gemini-2.5-flash').trim();
  const disabled = process.env.YD_DISABLE_AI === '1' || Boolean(process.env.YD_CAMPAIGN_DIR);
  // Oyuncunun yazdığı biyografi korunan anahtara (ana hesaptaki paralı yedek) gitmez
  if (playerSafeKeys({ ...fileEnv, ...process.env }).has(apiKey)) return { apiKey: '', model, enabled: false };
  return { apiKey, model, enabled: Boolean(apiKey) && !disabled };
}

export function fallbackPolishBio({ name = '', age = '', generation = '', archetype = '', temperament = '', motive = '', bio = '' } = {}) {
  const raw = String(bio || '').trim();
  const cleanRaw = raw.replace(/[.!?]+$/, '');
  const cleanMotive = String(motive || '').trim().replace(/[.!?]+$/, '');
  const who = String(name || '').trim() || 'Bu direnişçi';
  const genNote = /eski dünya/i.test(generation)
    ? 'Eski özgür dünyadan kalma alışkanlıklarıyla'
    : /işgal çocuğu/i.test(generation)
      ? 'İşgalin gölgesinde ve Solberg\'in dev ekranları altında büyümüş olmasına rağmen'
      : 'Enkaz yıllarında sokaklarda hayatta kalmayı öğrenmiş biri olarak';
  const archNote = archetype ? `${archetype.toLocaleLowerCase('tr-TR')} tecrübesiyle` : 'eski dünya teçhizatıyla';
  const tempNote = temperament ? `${temperament.toLocaleLowerCase('tr-TR')} mizacıyla ` : '';
  const ageNote = age ? `${age} yaşında, ` : '';
  const motiveTail = cleanMotive ? ` Direnişe katılma nedeni açık: ${cleanMotive}.` : '';

  if (!cleanRaw) {
    return `${ageNote}${genNote} ${tempNote}Sektör 04'ün yağmurlu ara sokaklarında izini kaybettirdi; ${archNote} artık yeraltı direnişinin saflarında.${motiveTail}`;
  }
  return `${cleanRaw}. ${who}, ${ageNote}${genNote} ${tempNote}Asayiş devriyelerinin ve Solberg'in düzeninin altında boyun eğmeyi reddedip ${archNote} Sektör 04 direnişine katıldı.${motiveTail}`;
}

export function fallbackPolishMotive({ archetype = '', temperament = '', motive = '', bio = '' } = {}) {
  const cleanMotive = String(motive || '').trim().replace(/[.!?]+$/, '');
  if (cleanMotive) {
    return `${cleanMotive} — Asayiş devriyelerinin ve Solberg düzeninin gölgesinde bundan vazgeçmeyecek.`.slice(0, 220);
  }
  const cleanBio = String(bio || '').trim().replace(/[.!?]+$/, '');
  const archHint = archetype ? `${archetype.toLocaleLowerCase('tr-TR')} becerilerini` : 'eski dünya tecrübesini';
  const tempHint = temperament ? `${temperament.toLocaleLowerCase('tr-TR')} kararlılığıyla ` : '';
  if (cleanBio) {
    return `Sektör 04'te boyun eğmeyi reddetmek ve ${tempHint}${archHint} işgale karşı kullanmak.`.slice(0, 220);
  }
  return '';
}

/**
 * Enriches a player's short draft bio & motive to fit the public "YENİ DÜZEN: İŞGALİN 20. YILI" setting
 * without discarding the player's core idea or tone. Never reads any secret GM files.
 */
export async function polishCharacterBio(input = {}) {
  const rawBio = String(input.bio || '').trim().slice(0, 500);
  const rawMotive = String(input.motive || '').trim().slice(0, 240);
  if (!rawBio && !rawMotive) {
    return { ok: false, error: 'Önce Hikâye veya Direnişe Katılma Amacı kutusuna en az birkaç kelime yaz.' };
  }

  const name = String(input.name || '').trim().slice(0, 64);
  const age = input.age ? String(input.age).slice(0, 8) : '';
  const generation = String(input.generation || '').trim().slice(0, 48);
  const archetype = String(input.archetype || '').trim().slice(0, 64);
  const temperament = String(input.temperament || '').trim().slice(0, 48);
  const motive = rawMotive;

  const cfg = getBioPolishConfig();
  if (!cfg.enabled) {
    return {
      ok: true,
      bio: fallbackPolishBio({ name, age, generation, archetype, temperament, motive, bio: rawBio }).slice(0, 580),
      motive: fallbackPolishMotive({ archetype, temperament, motive, bio: rawBio }),
      source: 'fallback'
    };
  }

  const prompt = [
    'Sen "YENİ DÜZEN: İŞGALİN 20. YILI" adlı karanlık bilimkurgu FRP oyununun karakter yazım asistanısın.',
    'Açık evren özeti: Dünya 20 yıl önce uzaylı İmparatorluk tarafından işgal edildi. Chairman Henrik Solberg dev ekranlardan propaganda yapıyor. Şehirler (Sektör 04 gibi) yağmurlu, karanlık, tarama dronları ve insan Asayiş devriyeleriyle dolu. Önemli nüans: Her kuşaktan (Eski Dünya, Ara Kuşak, İşgal Çocuğu) hem işgal/uzaylı taraftarı işbirlikçiler hem de direnişçiler çıkar.',
    'Görev: Oyuncunun yazdığı kısa geçmiş ve/veya amaç taslağını AL; onun ANA FİKRİNİ, MİZACINI ve DİRENİŞE KATILMA AMACINI seçtiği SINIFLA (arketiple) doğalca birleştirerek bu evrene uyan çarpıcı Türkçe bir geçmiş ("bio") ve tek cümlelik net bir direniş amacı ("motive") üret.',
    'Kurallar:',
    '- Oyuncu komik, asi, karanlık ya da çok kısa bir şey yazdıysa (örn. "Canı istedi") o tavrı mutlaka koruyup evrenin içine doğalca yedir.',
    '- Yalnızca geçerli JSON döndür: {"bio": "...", "motive": "..."} (markdown veya açıklama ekleme).',
    '- "bio" 2–3 cümle, en fazla 450 karakter olsun. "motive" 1 keskin cümle, en fazla 180 karakter olsun ve hikâyeyle organik bağ taşısın.',
    '- Oyuncunun yazdığı bakış açısına (1. veya 3. tekil şahıs) uy.',
    '',
    `Karakter Adı: ${name || '(belirtilmedi)'}`,
    `Yaş / Kuşak: ${age || '?'} · ${generation || '(belirtilmedi)'}`,
    `Sınıf / Arketip: ${archetype || '(belirtilmedi)'}`,
    `Mizaç / Karakteri: ${temperament || '(belirtilmedi)'}`,
    `Direnişe Katılma Amacı Taslağı: ${motive || '(belirtilmedi — hikâyeden doğal bir amaç türet)'}`,
    `Hikâye Taslağı: ${rawBio || '(belirtilmedi — amaçtan kısa bir geçmiş türet)'}`
  ].join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.8,
          maxOutputTokens: 360,
          responseMimeType: 'application/json'
        }
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const rawText = parts.map((p) => p?.text || '').join(' ').trim();
    if (!rawText) throw new Error('Empty response');

    const cleanField = (v, maxLen) => String(v || '').replace(/\s+/g, ' ').replace(/^["'“”]+|["'“”]+$/g, '').trim().slice(0, maxLen);
    let parsed = null;
    try {
      const stripped = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      parsed = JSON.parse(stripped);
    } catch { /* plain text fallback below */ }

    if (parsed && typeof parsed === 'object' && typeof parsed.bio === 'string' && parsed.bio.trim()) {
      const polishedBio = cleanField(parsed.bio, 580);
      const polishedMotive = cleanField(parsed.motive, 220) || fallbackPolishMotive({ archetype, temperament, motive, bio: polishedBio });
      return { ok: true, bio: polishedBio, motive: polishedMotive, source: 'gemini' };
    }
    const text = cleanField(rawText, 580);
    if (!text) throw new Error('Empty response');
    return {
      ok: true,
      bio: text,
      motive: fallbackPolishMotive({ archetype, temperament, motive, bio: text }),
      source: 'gemini'
    };
  } catch {
    return {
      ok: true,
      bio: fallbackPolishBio({ name, age, generation, archetype, temperament, motive, bio: rawBio }).slice(0, 580),
      motive: fallbackPolishMotive({ archetype, temperament, motive, bio: rawBio }),
      source: 'fallback'
    };
  }
}
