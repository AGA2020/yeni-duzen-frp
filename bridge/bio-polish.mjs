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

export function fallbackPolishBio({ name = '', age = '', generation = '', archetype = '', bio = '' } = {}) {
  const raw = String(bio || '').trim();
  const cleanRaw = raw.replace(/[.!?]+$/, '');
  const who = String(name || '').trim() || 'Bu direnişçi';
  const genNote = /eski dünya/i.test(generation)
    ? 'Eski özgür dünyayı hâlâ unutmayan biri olarak'
    : /işgal çocuğu/i.test(generation)
      ? 'İşgalin gölgesinde ve Solberg\'in dev propaganda ekranları altında büyümüş biri olarak'
      : 'Enkaz yıllarında sokaklarda hayatta kalmayı öğrenmiş biri olarak';
  const archNote = archetype ? `${archetype.toLowerCase()} tecrübesiyle` : 'eski dünya teçhizatıyla';
  const ageNote = age ? `${age} yaşında, ` : '';

  if (!cleanRaw) {
    return `${ageNote}${genNote} Sektör 04'ün yağmurlu ara sokaklarında izini kaybettirdi; ${archNote} artık yeraltı direnişinin saflarında.`;
  }
  return `${cleanRaw}. ${who}, ${ageNote}${genNote} Asayiş devriyelerinin ve Solberg'in sahte düzeninin altında daha fazla ezilmeyi reddetti; ${archNote} Sektör 04 direnişine katıldı.`;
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

  const name = String(input.name || '').trim().slice(0, 48);
  const age = input.age ? String(input.age).slice(0, 8) : '';
  const generation = String(input.generation || '').trim().slice(0, 48);
  const archetype = String(input.archetype || '').trim().slice(0, 64);

  const cfg = getBioPolishConfig();
  if (!cfg.enabled) {
    return {
      ok: true,
      bio: fallbackPolishBio({ name, age, generation, archetype, bio: rawBio }).slice(0, 580),
      source: 'fallback'
    };
  }

  const prompt = [
    'Sen "YENİ DÜZEN: İŞGALİN 20. YILI" adlı karanlık bilimkurgu FRP oyununun karakter yazım asistanısın.',
    'Açık evren özeti: Dünya 20 yıl önce uzaylı İmparatorluk tarafından işgal edildi. Chairman Henrik Solberg dev ekranlardan propaganda yapıyor. Şehirler (Sektör 04 gibi) yağmurlu, karanlık, tarama dronları ve insan Asayiş devriyeleriyle dolu. Direniş eski dünya silahlarıyla (AK-47, M4, eski tabancalar) yeraltında hayatta kalmaya çalışıyor.',
    'Görev: Oyuncunun yazdığı kısa geçmiş taslağını AL, onun ANA FİKRİNİ, KİŞİLİĞİNİ ve TONUNU HİÇ SİLMEDEN bu evrene tam uyan 2–3 cümlelik akıcı, çarpıcı Türkçe bir biyografiye geliştir.',
    'Kurallar:',
    '- Oyuncu komik, asi ya da çok kısa bir şey yazdıysa (örn. "Canı istedi") o tavrı mutlaka koruyup evrenin içine doğalca yedir.',
    '- Sadece saf biyografi metnini döndür; başlık, tırnak, madde işareti veya açıklama ekleme.',
    '- En fazla 420 karakter olsun. 1. tekil şahıs ("Ben...") veya 3. tekil şahıs olabilir, oyuncunun yazdığı bakış açısına uy.',
    '',
    `Karakter Adı: ${name || '(belirtilmedi)'}`,
    `Yaş / Kuşak: ${age || '?'} · ${generation || '(belirtilmedi)'}`,
    `Arketip: ${archetype || '(belirtilmedi)'}`,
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
          maxOutputTokens: 260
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
      bio: fallbackPolishBio({ name, age, generation, archetype, bio: rawBio }).slice(0, 580),
      source: 'fallback'
    };
  }
}
