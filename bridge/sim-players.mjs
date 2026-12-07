// Bot oyuncularla tek başına prova: GM'i (Antigravity) gerçek bir masa varmış gibi çalıştırır.
//
//   node bridge/sim-players.mjs --yeni --oyuncu 3 --tur 8     → önce yedek al, Tur 0'a sıfırla, 3 botla yeni kampanya
//   node bridge/sim-players.mjs --tur 5                        → mevcut kampanyada, yaşayan karakterleri bot olarak oynat
//   node bridge/sim-players.mjs --geri-yukle                   → provadan önceki yedeği geri yükle
//
// Seçenekler: --oyuncu N (1–5, varsayılan 3) · --tur N (varsayılan 8) · --bekle DK (GM için en fazla, varsayılan 15)
//             --tohum N (aynı hamle dizisi) · --port N · --token X
// Botlar her turda farklı hamle tipleri gönderir (uzun/kısa, tarzlı, replikli, bilerek tekrar eden "ateş"),
// bekleyen zarlarını atar ve GM'in anlatısını terminale basar. Sonunda yazım karnesini gösterir.
// ÖNEMLİ: Prova sırasında tarayıcıda Host sekmesi açık olmasın; host'u bu araç oynar.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WILLPOWER_MAX, statModifier } from '../docs/items.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CAMPAIGN_DIR = process.env.YD_CAMPAIGN_DIR ? path.resolve(process.env.YD_CAMPAIGN_DIR) : path.resolve(__dirname, '..', 'campaign');
const PROVA_LABEL = 'Prova öncesi (otomatik)';

// ---------- argümanlar ----------
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def;
};
const PLAYER_COUNT = Math.max(1, Math.min(5, Number(opt('oyuncu', 3)) || 3));
const TURNS = Math.max(1, Math.min(40, Number(opt('tur', 8)) || 8));
const GM_WAIT_MS = Math.max(1, Number(opt('bekle', 15)) || 15) * 60 * 1000;
const QUIET = flag('sessiz');

function readTokenFile() {
  try {
    const [token, port] = fs.readFileSync(path.join(CAMPAIGN_DIR, 'logs', 'host_token'), 'utf8').split('\n');
    return { token: token.trim(), port: Number(port) || null };
  } catch {
    return { token: '', port: null };
  }
}
const fileTok = readTokenFile();
const TOKEN = opt('token', process.env.YD_HOST_TOKEN || fileTok.token);
const PORT = Number(opt('port', process.env.PORT || fileTok.port || 3847));
const BASE = `http://127.0.0.1:${PORT}`;

// ---------- tekrarlanabilir rastgelelik ----------
let seed = Number(opt('tohum', Date.now() % 100000)) || 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(rand() * list.length)];

// ---------- botlar ----------
const BOTS = [
  {
    id: 'bot_kartal', name: 'Kaan "Kartal" Demir', firstName: 'Kaan', callsign: 'Kartal',
    archetype: 'Eski Asker / Nişancı', archetypeId: 'veteran', generation: 'Ara Kuşak (25–34)', generationId: 'between', age: 29,
    stats: { str: 14, agi: 16, end: 12, int: 10, cha: 10, ctrl: 12 }, hpBonus: 2,
    inventory: [{ id: 'bayonet', name: 'Eski Kasatura', type: 'melee' }, { id: 'bandage_1', name: 'Saha Sargı Bezi', type: 'med', uses: 1 }],
    temperament: 'Fevri, korumacı', motive: 'Kardeşini alan Asayiş birliğinden hesap sormak.',
    // Bilerek tekrar eden davranış: alışkanlık algılama ve NPC takılmasını sınar
    pool: [
      'Ateş ediyorum!',
      'En yakın hedefe ateş ediyorum. [Tarz: hızlı]',
      'Tetiğe asılıp koridoru tarıyorum. [Tarz: gösterişli]\n💬 "Gelin bakalım!"',
      'Yine ateş ediyorum, mermi bitene kadar.',
      'Kasaturayı çekip öndeki nöbetçinin üstüne atılıyorum. [Tarz: hızlı]'
    ],
    habitBias: 0.75
  },
  {
    id: 'bot_elif', name: 'Elif "Gölge" Yalın', firstName: 'Elif', callsign: 'Gölge',
    archetype: 'Yeraltı Casusu', archetypeId: 'infiltrator', generation: 'İşgal Çocuğu (18–24)', generationId: 'occupation_child', age: 22,
    stats: { str: 10, agi: 16, end: 10, int: 14, cha: 12, ctrl: 12 }, hpBonus: 0,
    inventory: [{ id: 'lockpick', name: 'Maymuncuk Takımı', type: 'tool' }, { id: 'smoke', name: 'El Yapımı Duman Bombası', type: 'tool', uses: 1 }],
    temperament: 'Soğukkanlı, şüpheci', motive: 'İşgal düzeninde büyüdü; gerçek özgürlüğü görmek istiyor.',
    pool: [
      'Gölgelerden ilerleyip devriyenin arkasına dolanıyorum; kimseye görünmeden kapıya ulaşmak istiyorum. [Tarz: sessiz]',
      'Maymuncukla yan kapının kilidini açmayı deniyorum, bu arada sokağı dinliyorum. [Tarz: dikkatli]',
      'Duvarın dibinden sürünüp kameranın kör noktasını arıyorum. [Tarz: sessiz]\n💬 "Bana iki dakika verin."',
      'Çatı hattına tırmanıp aşağıyı kolaçan ediyorum, kaçış yolu arıyorum. [Tarz: kurnaz]'
    ]
  },
  {
    id: 'bot_cem', name: 'Cem Arslan', firstName: 'Cem',
    archetype: 'Saha Doktoru', archetypeId: 'medic', generation: 'Eski Dünya (35+)', generationId: 'old_world', age: 41,
    stats: { str: 10, agi: 10, end: 12, int: 14, cha: 12, ctrl: 16 }, hpBonus: 0,
    inventory: [{ id: 'medkit', name: 'Travma Çantası', type: 'med', uses: 2 }, { id: 'stim', name: 'Acil Ağrı Kesici', type: 'med', uses: 1 }],
    temperament: 'İyicil, sabırlı', motive: 'Hastanesi kapatıldı; insanları hayatta tutmak için direnişte.',
    pool: [
      'Marek\'in yanına eğilip ona sakin olmasını söylüyorum, ekibi yatıştırmaya çalışıyorum.\n💬 "Nefes alın. Panik bizi öldürür."',
      'Nöbetçiyle konuşup bizi hasta nakli diye geçirmesi için ikna etmeye çalışıyorum. [Tarz: kurnaz]\n💬 "Arkada ateşli bir çocuk var, vaktimiz yok."',
      'Yaralı biri var mı diye ekibi kontrol ediyorum, çantamı hazır tutuyorum. [Tarz: dikkatli]',
      'Geride kalıp çevredeki sivilleri tehlikeden uzaklaştırıyorum.'
    ]
  },
  {
    id: 'bot_deniz', name: 'Deniz Kara', firstName: 'Deniz',
    archetype: 'Kaçakçı / Sürücü', archetypeId: 'smuggler', generation: 'Ara Kuşak (25–34)', generationId: 'between', age: 31,
    stats: { str: 12, agi: 14, end: 12, int: 12, cha: 12, ctrl: 12 }, hpBonus: 1,
    inventory: [{ id: 'fake_id', name: 'Sahte Asayiş Geçiş Kartı', type: 'tool' }, { id: 'crowbar', name: 'Çelik Levye', type: 'melee' }],
    temperament: 'Fırsatçı, esprili', motive: 'Borcunu silmek için direnişe çalışıyor.',
    // Bilerek çok kısa hamleler: kısa hamle uyarısını ve sessiz oyuncu takibini sınar
    pool: ['Bekliyorum.', 'Takip ediyorum.', 'İzliyorum.', 'Arabada kalıyorum.']
  },
  {
    id: 'bot_nora', name: 'Nora "Röle" Aksoy', firstName: 'Nora', callsign: 'Röle',
    archetype: 'Teknisyen / Hacker', archetypeId: 'techie', generation: 'İşgal Çocuğu (18–24)', generationId: 'occupation_child', age: 24,
    stats: { str: 10, agi: 14, end: 10, int: 16, cha: 12, ctrl: 12 }, hpBonus: 0,
    inventory: [{ id: 'jammer', name: 'El Yapımı Sinyal Bozucu', type: 'tool', uses: 2 }, { id: 'toolkit', name: 'Bypass & Lehim Kiti', type: 'tool' }],
    temperament: 'Meraklı, aceleci', motive: 'Uzaylı ağının nasıl çalıştığını çözmek istiyor.',
    pool: [
      'Telsiz frekanslarını tarayıp asayişin konuşmalarını dinliyorum. [Tarz: dikkatli]',
      'Kontrol noktasının tarama terminaline sızmaya çalışıyorum. [Tarz: kurnaz]\n💬 "Şifreleri hâlâ 2041 standardında, inanılmaz."',
      'Sinyal bozucuyu hazırlayıp dronun geçişini bekliyorum.',
      'Etraftaki kabloları inceleyip kameraların güç hattını arıyorum. [Tarz: sessiz]'
    ]
  }
];

function botCharacter(bot, isHost) {
  const maxHp = 10 + statModifier(bot.stats.end) + (bot.hpBonus || 0);
  return {
    id: bot.id, name: bot.name, firstName: bot.firstName, lastName: '', callsign: bot.callsign || '',
    age: bot.age, generation: bot.generation, generationId: bot.generationId,
    archetype: bot.archetype, archetypeId: bot.archetypeId, portrait: `assets/portrait_${bot.archetypeId}.jpg`,
    stats: { ...bot.stats }, hp: maxHp, maxHp, stress: 0, willpower: WILLPOWER_MAX, cover: 'open', coverIntent: null, pendingUse: null,
    statusEffects: [], inventory: structuredClone(bot.inventory),
    temperament: bot.temperament, motive: bot.motive, bio: `[PROVA BOTU] ${bot.motive}`,
    locked: true, ready: false, draftAction: '', alive: true, dyingTurns: 0, isHost
  };
}

// ---------- HTTP ----------
async function api(method, p, body) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Host-Token': TOKEN },
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch { /* boş */ }
  if (!res.ok) throw new Error(`${method} ${p} → ${res.status} ${json?.error || ''}`.trim());
  return json;
}
const getState = async () => (await api('GET', '/api/state')).state;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- ekrana basma ----------
const C = process.stdout.isTTY ? { dim: '\x1b[2m', b: '\x1b[1m', y: '\x1b[33m', c: '\x1b[36m', m: '\x1b[35m', g: '\x1b[32m', r: '\x1b[0m' } : { dim: '', b: '', y: '', c: '', m: '', g: '', r: '' };
const seenFeed = new Set();
function printNewFeed(state, { initial = false } = {}) {
  for (const e of state.feed || []) {
    if (!e?.id || seenFeed.has(e.id)) continue;
    seenFeed.add(e.id);
    if (initial) continue;
    const text = String(e.text || '').trim();
    if (!text) continue;
    if (e.type === 'narration') console.log(`\n${C.b}[${e.speaker || 'SAHNE'}]${C.r} ${text}`);
    else if (e.type === 'npc' || e.type === 'broadcast') console.log(`${C.m}${C.b}${e.speaker || 'NPC'}:${C.r}${C.m} ${text}${C.r}`);
    else if (e.type === 'roll') console.log(`${C.y}  🎲 ${e.speaker}: ${text}${C.r}`);
    else if (e.type === 'system' && !QUIET) console.log(`${C.dim}  ⚙ ${e.speaker}: ${text}${C.r}`);
  }
}

// ---------- prova ----------
async function main() {
  if (!TOKEN) {
    console.error('❌ Host anahtarı bulunamadı. Köprüyü (node bridge/gm-bridge.mjs) başlattığından emin ol ya da --token ile ver.');
    process.exitCode = 1;
    return;
  }
  try {
    await fetch(`${BASE}/api/health`);
  } catch {
    console.error(`❌ Köprüye ulaşılamadı (${BASE}). Önce: node bridge/gm-bridge.mjs`);
    process.exitCode = 1;
    return;
  }

  if (flag('geri-yukle')) {
    const { saves } = await api('GET', '/api/saves');
    const prova = (saves || []).find((s) => s.label === PROVA_LABEL);
    if (!prova) {
      console.error(`❌ "${PROVA_LABEL}" adlı bir yedek yok.`);
      process.exitCode = 1;
      return;
    }
    await api('POST', '/api/saves/load', { id: prova.id });
    console.log(`✅ Provadan önceki kampanya geri yüklendi (${prova.id}, Tur #${prova.turnNumber ?? 0}).`);
    return;
  }

  let botIds;
  if (flag('yeni')) {
    console.log(`${C.c}💾 Mevcut kampanya yedekleniyor: "${PROVA_LABEL}"…${C.r}`);
    await api('POST', '/api/saves/create', { label: PROVA_LABEL });
    await api('POST', '/api/saves/reset');
    const bots = BOTS.slice(0, PLAYER_COUNT);
    const players = Object.fromEntries(bots.map((b, i) => [b.id, botCharacter(b, i === 0)]));
    await api('POST', '/api/sync-players', { players, announcement: `🤖 Prova: ${bots.map((b) => b.name).join(', ')} masaya oturdu.` });
    botIds = bots.map((b) => b.id);
    printNewFeed(await getState(), { initial: true });
    console.log(`${C.c}🚐 ${PLAYER_COUNT} botla yeni kampanya başlatılıyor. GM'i bekliyorum…${C.r}`);
    await api('POST', '/api/turn', {
      eventType: 'start_campaign',
      players,
      actions: [{ playerId: botIds[0], playerName: 'HOST', text: 'Tüm ekip sivil örtüyle (ateşli silah yok) araçta; hedef çatışmadan kaçınarak Sektör 04 Direniş HQ\'ya sessizce ulaşmak. Açılış sekansını başlat.' }]
    });
  } else {
    const st = await getState();
    if (st.phase === 'lobby') {
      console.error('❌ Kampanya lobide. Botlarla yeni bir prova için --yeni kullan (mevcut durum önce yedeklenir).');
      process.exitCode = 1;
      return;
    }
    botIds = Object.values(st.players || {}).filter((p) => p.alive !== false).map((p) => p.id);
    printNewFeed(st, { initial: true });
    console.log(`${C.c}🤖 Mevcut kampanyada ${botIds.length} karakter bot olarak oynanıyor (Tur #${st.turnNumber}).${C.r}`);
  }

  const botFor = (pid) => BOTS.find((b) => b.id === pid);
  const lastAction = {};
  let turnsSent = 0;
  let gmWaitStart = null;
  let rolling = false;

  while (true) {
    const st = await getState();
    printNewFeed(st);

    if (st.phase === 'lobby' && st.profileReview?.corrections?.length) {
      throw new Error('GM prova profillerinde düzeltme istedi. Prova başlamadı.');
    }
    if (st.phase === 'gm_thinking' || st.profileReview?.pending) {
      gmWaitStart ??= Date.now();
      if (Date.now() - gmWaitStart > GM_WAIT_MS) {
        console.error(`\n⏱️ GM ${Math.round(GM_WAIT_MS / 60000)} dakikadır cevap vermedi. Antigravity GM sohbeti çalışıyor mu? Prova durduruldu.`);
        break;
      }
      await sleep(1000);
      continue;
    }
    if (gmWaitStart) {
      console.log(`${C.dim}  ⏱️ GM cevabı: ${Math.round((Date.now() - gmWaitStart) / 1000)} sn${C.r}`);
      gmWaitStart = null;
    }

    if (st.phase === 'awaiting_roll') {
      const mine = (st.pendingRolls || []).find((r) => !r.resolved && botIds.includes(r.playerId));
      if (mine && !rolling) {
        rolling = true;
        try {
          await api('POST', '/api/turn', { eventType: 'roll_request', rollId: mine.id, playerId: mine.playerId, players: st.players });
        } catch (err) {
          console.warn(`  ⚠️ Zar atılamadı (${mine.id}): ${err.message}`);
        }
        rolling = false;
      }
      await sleep(600);
      continue;
    }

    if (st.phase === 'playing') {
      if (turnsSent >= TURNS) break;
      const alive = botIds.map((id) => st.players?.[id]).filter((p) => p && p.alive !== false);
      if (!alive.length) {
        console.log('\n💀 Tüm botlar düştü. Prova bitti.');
        break;
      }
      const actions = alive.map((p) => {
        const bot = botFor(p.id);
        let text;
        if (bot) {
          // Alışkanlıklı bot çoğu tur aynı türde hamle yapar
          text = bot.habitBias && lastAction[p.id] && rand() < bot.habitBias ? pick(bot.pool.slice(0, 4)) : pick(bot.pool);
        } else {
          text = pick(['Etrafı dikkatlice kolaçan ediyorum.', 'Ekibin yanında kalıp tetikte bekliyorum.', 'En yakın siperin arkasına geçiyorum.']);
        }
        lastAction[p.id] = text;
        return { playerId: p.id, playerName: p.name, cover: p.cover, coverIntent: null, text };
      });
      turnsSent++;
      console.log(`\n${C.g}${C.b}── TUR ${turnsSent}/${TURNS} (oyun turu #${st.turnNumber}) ──${C.r}`);
      for (const a of actions) console.log(`${C.g}  ▸ ${a.playerName}: ${a.text.replace(/\n/g, ' ')}${C.r}`);
      await api('POST', '/api/turn', { eventType: 'player_turn', actions, players: st.players });
      await sleep(500);
      continue;
    }

    await sleep(1000);
  }

  // Karne
  try {
    const report = await api('GET', '/api/writing-stats');
    console.log(`\n${C.c}${C.b}📊 GM YAZIM KARNESİ${C.r}`);
    for (const line of report.lines || []) console.log(`  • ${line}`);
  } catch (err) {
    console.warn('Karne alınamadı:', err.message);
  }
  if (flag('yeni')) {
    console.log(`\n${C.y}↩️  Gerçek kampanyana dönmek için: node bridge/sim-players.mjs --geri-yukle${C.r}`);
  }
}

main().catch((err) => {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
});
