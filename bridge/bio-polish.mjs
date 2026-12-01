import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const archNote = archetype ? `${archetype.toLowerCase()} tecrübesiyle` : 'eski dünya teçhizatıyla';
  const tempNote = temperament ? `${temperament.toLowerCase()} mizacıyla ` : '';
  const ageNote = age ? `${age} yaşında, ` : '';
  const motiveTail = cleanMotive ? ` Direnişe katılma nedeni açık: ${cleanMotive}.` : '';

  if (!cleanRaw) {
    return `${ageNote}${genNote} ${tempNote}Sektör 04'ün yağmurlu ara sokaklarında izini kaybettirdi; ${archNote} artık yeraltı direnişinin saflarında.${motiveTail}`;
  }
  return `${cleanRaw}. ${who}, ${ageNote}${genNote} ${tempNote}Asayiş devriyelerinin ve Solberg'in düzeninin altında boyun eğmeyi reddedip ${archNote} Sektör 04 direnişine katıldı.${motiveTail}`;
}

/**
 * Enriches a player's short draft bio to fit the public "YENİ DÜZEN: İŞGALİN 20. YILI" setting
 * without discarding the player's core idea or tone. Never reads any secret GM files.
 */
export async function polishCharacterBio(input = {}) {
  const rawBio = String(input.bio || '').trim().slice(0, 500);
  if (!rawBio) {
    return { ok: false, error: 'Önce biyografi kutusuna en az birkaç kelime yaz.' };
  }

  const name = String(input.name || '').trim().slice(0, 64);
  const age = input.age ? String(input.age).slice(0, 8) : '';
  const generation = String(input.generation || '').trim().slice(0, 48);
  const archetype = String(input.archetype || '').trim().slice(0, 64);
  const temperament = String(input.temperament || '').trim().slice(0, 48);
  const motive = String(input.motive || '').trim().slice(0, 240);

  const cfg = getBioPolishConfig();
  if (!cfg.enabled) {
    return {
      ok: true,
      bio: fallbackPolishBio({ name, age, generation, archetype, temperament, motive, bio: rawBio }).slice(0, 580),
      source: 'fallback'
    };
  }

  const prompt = [
    'Sen "YENİ DÜZEN: İŞGALİN 20. YILI" adlı karanlık bilimkurgu FRP oyununun karakter yazım asistanısın.',
    'Açık evren özeti: Dünya 20 yıl önce uzaylı İmparatorluk tarafından işgal edildi. Chairman Henrik Solberg dev ekranlardan propaganda yapıyor. Şehirler (Sektör 04 gibi) yağmurlu, karanlık, tarama dronları ve insan Asayiş devriyeleriyle dolu. Önemli nüans: Her kuşaktan (Eski Dünya, Ara Kuşak, İşgal Çocuğu) hem işgal/uzaylı taraftarı işbirlikçiler hem de direnişçiler çıkar.',
    'Görev: Oyuncunun yazdığı kısa geçmiş taslağını AL; onun ANA FİKRİNİ, MİZACINI ve DİRENİŞE KATILMA AMACINI seçtiği SINIFLA (arketiple) doğalca birleştirerek bu evrene uyan 2–3 cümlelik akıcı, çarpıcı Türkçe bir geçmiş metnine geliştir.',
    'Kurallar:',
    '- Oyuncu komik, asi, karanlık ya da çok kısa bir şey yazdıysa (örn. "Canı istedi") o tavrı mutlaka koruyup evrenin içine doğalca yedir.',
    '- Sadece saf biyografi metnini döndür; başlık, tırnak, madde işareti veya açıklama ekleme.',
    '- En fazla 450 karakter olsun. 1. tekil şahıs ("Ben...") veya 3. tekil şahıs olabilir, oyuncunun yazdığı bakış açısına uy.',
    '',
    `Karakter Adı: ${name || '(belirtilmedi)'}`,
    `Yaş / Kuşak: ${age || '?'} · ${generation || '(belirtilmedi)'}`,
    `Sınıf / Arketip: ${archetype || '(belirtilmedi)'}`,
    `Mizaç / Karakteri: ${temperament || '(belirtilmedi)'}`,
    `Direnişe Katılma Amacı: ${motive || '(belirtilmedi)'}`,
    `Oyuncunun Taslağı: ${rawBio}`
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
          maxOutputTokens: 280
        }
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .map((p) => p?.text || '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .replace(/^["'“”]+|["'“”]+$/g, '')
      .trim();
    if (!text) throw new Error('Empty response');
    return { ok: true, bio: text.slice(0, 580), source: 'gemini' };
  } catch {
    return {
      ok: true,
      bio: fallbackPolishBio({ name, age, generation, archetype, temperament, motive, bio: rawBio }).slice(0, 580),
      source: 'fallback'
    };
  }
}
