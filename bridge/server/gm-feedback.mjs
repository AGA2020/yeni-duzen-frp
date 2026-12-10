// GM geri bildirimi: notlar, kural özeti (brief), paket diyeti, teçhizat özeti
// (bridge/gm-bridge.mjs'ten bölündü; giriş noktası ve zamanlayıcılar gm-bridge.mjs'te)
import { CURRENT_VERSION } from '../../docs/changelog.js';
import { ROLL_TAGS, armorOf, assignLoadoutSlots, isProficientWithWeapon, itemRule, playerProficiencies, weaponTierOf } from '../../docs/items.js';
import { protocolChangesSince } from '../protocol-changes.mjs';
import { NPC_LINE_LIMIT, npcKey } from '../writing-aid.mjs';
import { isNpcTaskDialogue } from '../npc-dialogue.mjs';
import { LOGS_DIR, readJsonSafe, writeJsonAtomic } from './store.mjs';
import path from 'node:path';

// ================= GM FEEDBACK =================
// The GM is an AI agent: it only knows what it reads. Every inbox packet therefore carries a short
// rules brief, each player's loadout, and notes about mistakes the bridge caught (or fixed) in the
// GM's previous reply. Notes are private to the GM (logs/ is git-ignored, never sent to players).
export const GM_NOTES_PATH = path.join(LOGS_DIR, 'gm_notes.json');
export let gmNotes = readJsonSafe(GM_NOTES_PATH, []);

export function noteGm(level, text, battlemapScope = null) {
  gmNotes.push({ level, text, ...(battlemapScope ? { battlemapScope } : {}) });
  if (gmNotes.length > 25) gmNotes = gmNotes.slice(-25);
  writeJsonAtomic(GM_NOTES_PATH, gmNotes);
}

// Yedek yükleme / sıfırlamada notları temizler (gmNotes yalnız bu modülden atanır)
export function clearGmNotes() {
  gmNotes = [];
  writeJsonAtomic(GM_NOTES_PATH, gmNotes);
}

export function takeGmNotes(state) {
  const notes = gmNotes;
  gmNotes = [];
  writeJsonAtomic(GM_NOTES_PATH, gmNotes);
  return notes.filter(({ text, battlemapScope: scope }) => {
    if (scope) return scope.sessionId === (state?.gmSessionId ?? null) &&
      scope.sceneTitle === (state?.scene?.title ?? null) &&
      scope.mapTitle === (state?.tacticalMap?.title ?? null) &&
      scope.backdropUrl === state?.tacticalMap?.backdropUrl;
    // A previous bridge may have queued an already-installed map instruction without scope.
    const legacyUrl = /^🗺️ Battlemap hazır ve saha krokisine yerleştirildi: (\S+?)\. (?:Görsel Ajanı|HİZALAMA:)/u.exec(text)?.[1];
    return !legacyUrl || legacyUrl === state?.tacticalMap?.backdropUrl;
  }).map(({ battlemapScope, ...note }) => note);
}

export const GM_BRIEF = [
  'Düşman profilleri (MEKANIK). tokens[] ve combatPatch.enemies[] içinde profile olarak asayis_tazisi veya gozetmen_alpha kullan. Tazı keşif izini patrolEvents.kind = track ile izler. Ekip Alpha’yı ilk gördüğünde göğüs plakasına anlatıda ya da eski modeli tanıyan bir NPC’nin repliğinde bir kez değin. Alpha mızrağı savurduğunda ventsOpen: true yaz ve oyuncuya gözlem ve karşılık alanı bırak.',
  'Alpha canını azaltan veya saf dışı bırakan yama hitZone belirtir: chest, vents, other. Uyarı varsa önce hedefi netleştir; uygulanmayan hasarı olmuş gibi anlatma (protokol/MEKANIK.md).',
  `Protokol v${CURRENT_VERSION}. node bridge/wait-for-turn.mjs --summary açılışta kısa NPC kartlarını ve hikâye özetini verir. Ayrıntı için npcs.json veya story_ledger.md içindeki ilgili kayda bak. Yeni sohbette GM_PROTOCOL.md ve protokol/KAMPANYA.md'yi oku. Diğer ekleri Ekler Dizini'ndeki durumlarda aç. Sürüm değişince protocolChanges.reread dosyalarını oku.`,
  'Zarları köprü atar (v4.0: 6 stat str|agi|end|int|cha|ctrl, 0–20 D&D ölçeği → mod −5..+5): sen yalnızca pendingRolls iste. resolvedRolls içindeki sonuçlara mod, stres, siper, avantaj, destek, sınıf pasifi ve mermi zaten uygulanmıştır; tekrar uygulama.',
  'DC, hamlenin önündeki somut engelin eşiğidir. Sonucu belli işte zar isteme. Aynı engel ve koşullarda aynı DC’yi kullan. Her zar için dc (1–30 tam sayı) veya tier yaz: kolay 10, orta 13, zor 16, ölümcül 19. Stres, ortam ve siper etkileri zar toplamına zaten uygulanır.',
  'Ateş: fireMode "shot" ÇEV ile isabet arar; sisli sahnede belirli hedefin kroki id’sini targetTokenId ile yaz. "suppress" KONTROL ile suppressForPlayerId oyuncusuna geçiş açar. İkisi için weaponId yaz. Bastırma başarılıysa sonraki turdaki ilk riskli geçiş zarına (tags: ["escape"]) köprü +2 verir. Hasar ekleme.',
  `Avantaj etiketleri ("tags"): ${Object.keys(ROLL_TAGS).join(', ')}. GM avantajı: "advantage": true / "disadvantage": true.`,
  'Savunma: oyuncunun tepkisine göre defenseReaction "evade" (ÇEV), "hold" (KONTROL), "endure" (DAYAN.). Sonuç konumla belliyse zar isteme. Zarsız düşman baskısı için combatPatch.pressureAction yaz. Her sahnede coverAvailable ve coverNote, siper koşusunda coverOnSuccess kullan.',
  'Hasar: playerPatches.hpDelta (siper ve zırh otomatik düşer; kuşatma/patlama için ignoreCover / ignoreArmor).',
  'Stres: stressDelta (maks 10, DAYAN. mod +3→11, +4→12, +5→13, maks değerde KONTROL kırılma zarı açılır). İrade: playerPatches[id].willpowerEvent = compromise (ilkeye ağır taviz −1), shock (sarsıcı kayıp/ihanet −2), stand_by_principle (baskıda ilkeye bağlılık +1), reflection (sarsıntıyla yüzleşme +1). Karakter başına görevde en fazla +1. Gerçek yeni görevde yeni missionId kullan. Sayaçlar: clockPatch.',
  'Tehlike sayacı: neyin ilerleteceğini ve dolunca değişecek koşulu baştan belirle; oyuncunun görebileceği riski karar öncesi göster. Dolunca sonucu aynı sahnede uygula. Riskli operasyonda temel başarı ile isteğe bağlı kazancı ayır; sırf baskı için zar zorluğunu artırma (MEKANIK/KAMPANYA).',
  'Eşya kullanımları tur gönderilirken uygulanır (actions[].itemUse); HP/stres değişimlerini tekrar ekleme. Ortak HQ/araç kasasını stashPatch: { label, accessible, add, remove } ile yönet (sahaya çıkınca accessible: false yap). Bir oyuncu destek verdiyse (actions[].assistTarget), köprü hedef arkadaşın bu turki ilk zarına +2 ekler (en çok 10 m; "team" ise istediğin ilk yakın arkadaşın zarına); bonus yazma, sahnede ortak hamleyi anlat.',
  'Dost NPC eşyası için paketteki allyInventories miktarına bak. Her gerçekleşen bomba atışı için npcInventoryPatch.use içine { npcId, itemId: "grenade" } ekle (duman bombası "smoke"). Stok 0 ise atış ve etkisini yazma. npcInventoryPatch.add yalnız gerçekleşen ikmal için { npcId, itemId, uses } alır.',
  'İkna Çekişmesi (contested: true, stat: "cha"): görevi/ekibi tehlikeye atan çelişkili hamlelerde (ör. sessiz geçilecek noktada çatışma açma) herkese aç; çatışma içi bireysel hamle ve planlı dağılma (ör. 2\'ye ayrılan tünel) serbesttir.',
  'Çatışma İnisiyatifi: combatPatch: { active: true, enemies: [{ id, name, ctrl }] } ile köprü oyuncular, düşmanlar ve çatışan müttefik NPC’ler için açılışta 1d20+KONTROL modu atar. Yalnız sonradan katılanlar kendi inisiyatiflerini atar; mevcut zarlar çatışma boyunca sabittir. Çatışmaya katılmayacak müttefikin kroki jetonuna combatant: false yaz. Açılışta surprise: players|enemies|none (gizlilikte köprü seçebilir). İlk raundu combat.surprise ile, dost NPC hamleleri dahil tüm aksiyonları combat.order sırasıyla çöz.',
  'Devriye: nöbetçiyi her tur elle taşıma; tacticalMapPatch.tokens[].patrol: [{ x, y, facing? }] ver, köprü her yeni oyuncu turunda sıradaki durağa yürütür; fark eden nöbetçi alert ile gördüğü yere yürür, orada 2 tur bakınır ve kimseyi bulamazsa rotasına ya da ilk yerine kendisi döner (alert: false erken sakinleştirir). Pakette patrolEvents gelir.',
  'Savaş sisi: tacticalMapPatch.fog: true (+ visionM, varsayılan 15 m) ile oyuncular yalnız ekibin gördüğü düşmanları görür; pusucuyu tokens[].hidden: true ile sakla. Oyuncuların görmediği düşmanı anlatıda ele verme.',
  'Gürültü: anlattığın ses için noises: [{ x, y, rM?, label }] ekle; halkadaki düşmanlar sıradaki tur oraya yürür. Tetikleyicide noise / failNoise (m). Oyuncular 🪨 Taş At ile dikkat dağıtabilir; pakette noiseEvents gelir.',
  'Kapılar: props içinde kind: door (open, locked, lockDc, key, creaky). Kapalı kapı görüşü ve geçişi keser; oyuncular yanına gidip açar/kapatır ya da kilidi kurcalar, nöbetçiler yollarındaki kapıyı açık bırakır. Pakette doorEvents gelir.',
  'Anlık Saha Krokisi: önemli yeni mekân/çatışmalarda tacticalMapPatch: { replace: true, title, props, zones, tokens } kur. Hazır 2.5D parça varsa visualAsset kullan; yoksa 90° kuşbakışı battlemap\'i mediaRequests ile Görsel Ajanına ısmarla (ASLA hareketli minibüs/araç/insan/dron boyatma — yalnız sabit mekân; hareketli araçlar SVG çizilir). Anlatıda veya coverNote\'ta yeni araç/barikat/engel tarif ettiysen aynı turda props/zones içine ekle (kroki anlatıyla çelişmesin). Battlemap teslim edilince gmNotes\'taki dosya yolundan resmi inceleyip kayık props kutularını hizala. Çatışma dışında oyuncular krokide serbest gezer: exploreMoves olmuş sayılır; jetonunu yürütmeden yalnız yazan oyuncuyu anlatında bir yere götürüyorsan tokenMoves ile sen taşı, zones/watchers varsa fark edilmeyi anlat ya da zar iste; yürümenin anlamsız olduğu yerde tacticalMapPatch.explore: false (+exploreNote) ile kapat (kapalıyken moveIntent gelir, tokenMoves ile taşı). Keşifte anında olması gerekeni triggersPatch ile kur (zone/interact; reveal, roll, successText/failText, halt, note); gizlenme sahnesinde tacticalMapPatch.stealth: true. triggerEvents ve exploreHalt olmuş olaylardır: devamını anlat, sonuçlarını yamalarla uygula. Çatışmada actions[].move köprünün uyguladığı taahhütlü harekettir (jeton zaten taşındı, tekrar taşıma; yalnız gerekçeyle tokenMoves ile geri al).',
  'Alt ajanlar: invoke_subagent(TypeName: "self", Workspace: "inherit" — ASLA "branch", Model: "inherit"). Alt ajanlar senin kotandan harcar: seyrek çıkar, prompt\'u kısa tut. Yalnız kritik yolun DIŞINDA kullan. Görsel üretimi, arşiv (story_ledger/npcs.json), özet taslağı ve battlemap hizalaması → alt ajan; turun anlatısı, mekanik kararlar ve outbox gönderimi → daima sen. Gönderimden sonra alt ajanları beklemeden wait-for-turn\'ü yeniden başlat.',
  'Özel Sahne Görselleri (Videolara Sıkışıp Kalma!): Hazır MP4 videolar yalnız açılış, HQ ve gerçek büyük kriz patlamaları içindir. Yeni her özgün mekânda, kritik olayda veya 3–4 tur aynı videoda kalındığında mutlaka mediaRequests: [{ kind: "scene", prompt: "oyuncuların göreceği, somut, sırsız 16:9 tarif" }] ısmarla (en fazla 3 iş; turunu bekletmez, Görsel Ajanı paralelde üretip yerleştirir).',
  'Tekrarsız açılış: her start_campaign paketinde temel çerçeveyi (sivil örtü, Marek\'in minibüsü, 3. Bulvar → Direniş HQ & cephanelik hedefi) koru ama önceki denemelerin ilk sahne krizini/aynı ikincil NPC olayını tekrarlama; bu oturuma özel taze bir açılış engeli kur.',
  'Prova: cevabı önce campaign/outbox/drafts/ içine yaz, sonra `node bridge/check-reply.mjs campaign/outbox/drafts/<dosya>.json --send` çalıştır. Hata varsa gönderilmez; uyarı/üslup notlarını düzeltip tekrar çalıştır.',
  'Kampanya omurgası: bölgesel özgürlükten geniş mücadeleye oyuncu seçimiyle ilerle. Aktif hedefi, önceki kazanımın dünyadaki karşılığını ve açık iplikleri story_ledger.md içinde arşivciyle güncelle; yeni görev veya kriz dayatma. Ayrıntı: protokol/KAMPANYA.md.',
  'İstihbarat görevi: aranan bilgi ve başarı ölçütü baştan bilinsin. Görüşme veya sızma tek başına hedefi tamamlayabilir. Belirsiz NPC iknasında normal Karizma zarı kullan. Çatışma seçimi öncesinde görünür riski ve geri çekilme imkânını göster (KAMPANYA/MEKANIK).',
  'Baş düşman: Chairman Henrik Solberg için kanonik kimlik ve NPC bilgisinin sınırlarını koru; bağımsız siyasi hedeflerini, kararlarının görünür sonuçlarını, kişisel bağları ve kayıplarını işle. Sırf görünür olsun diye anons, misilleme ya da yüzleşme dayatma (protokol/KAMPANYA.md).',
  'Yazım döngüsü: PLANLA (her hamleye bir sonuç, zar sonuçlarına sadakat, aktif hedefe bağ, kalıcı sonuç, gerekirse nedensel komplikasyon, NPC niyeti, oyuncuya karar alanı) → YAZ → DENETLE. Plan yalnızca düşünme adımında kalır; outbox\'a, feed metnine veya fısıltıya ASLA yazılmaz (köprü sızıntıyı reddeder).',
  'Zar kartı: pendingRolls[].reason somut, spoilersız hamleyi söylesin. Doğal 1: ters dönüş ve mevcut bedel ayrı kısa anlatı bloğunda; varsa kurtarış aynı turun sonraki narration bloğunda pauseBefore: true ile. Ek ceza veya tur yok (protokol/YAZIM.md).',
  'writingAid.callbacks: köprünün kaydettiği eski anılar (kritik zarlar, boşa düşen tetik, kırılmalar, ölümler, yeminler, güven değişimleri). Uygun düşerse birini NPC repliğinde veya anlatıda an; andıysan cevabına "usedCallbacks": ["<id>"] yaz. Büyük bir yemin/vicdan kararı yaşanırsa "memoryAdd": [{ "text": "...", "kind": "vow|bond", "playerIds": [...] }] ile kaydet. NPC güveni dönüm noktasında değişirse codexAdd.npcs[].trustDelta (+1/-1, −2..+2) kullan (dışarıdan görünen tavır, sıfır spoiler).',
  'actions[].style (dikkatli|hızlı|sessiz|gösterişli|kurnaz) hamlenin tarzıdır: sonucu, zar zorluğunu/avantajını ve yan etkisini buna göre tart. actions[].speech karakterin ağzından çıkan replik: anlatıda yaşat, NPC\'ler buna cevap verebilir.',
  'Hazırlık defteri (campaign/gm_secret/hazirlik.md): planlarken bak. writingAid.prep sahne değişince deftere bak/tazelet, tempo gelince mevcut hedef ve koşullu fırsatları gözden geçir der; defteri hazırlık alt ajanı yazar (HAZIRLIK_AJANI_PROTOKOLU.md), sen kullandığını [x] KULLANILDI diye işaretlersin.',
  'writingAid.tempo mekanik durgunluk sinyali, anlatı tıkanmasının kanıtı değil. RP, bilgi ve plan ilerliyorsa sahnede kal; gerçek tıkanmada hedef/fırsat/sonuç sun, yeni kriz zorlama. Bölüm özetini (recapPatch) yalnız oturum sonu paketinde yaz; oyun ortasında sahneyi kendiliğinden kapatıp zaman atlama.',
  'Göreve Geçiş & Yaklaşma (Işınlama Yasağı): Yeni görev veya uzak mekân açılırken ekibi tek turda aksiyonun ortasına IŞINLAMA. Önce 2–3 yaklaşma rotası/hazırlık seçeneği bırak (cadde, tünel, çatı/keşif), gerektiğinde rotada 1 kısa yol/gözlem anı oynat, sahneyi hedefin ortasına değil eşiğine kes ki ilk teması (sızma, blöf, pusu, baskın) oyuncular başlatsın (protokol/YAZIM.md).',
  'Edebî Ritim & Anti-Kalıp (protokol/YAZIM.md): 1 tur = 1 an (çatışma sonu + yolculuk + varışı tek paragrafta özetleme); zar öncesi turu 2–3 cümle kısa tutup asıl tasviri zar sonucuna sakla; 600+ karakter duvar paragraf yerine 2–3 kısa narration bloğu yaz; NPC\'lere "birincisi/ikincisi, karar sizin" menüsü okutma; klişelerden, ünlem enflasyonundan (en fazla 1–2 "!") ve [Tarz] kelimesini sıfat diye kopyalamaktan kaçın; oyuncu RP anlarına alan bırak.',
  'writingAid.continuity: yakın anlatıya ve sahneyi ilgilendiren açık notlara bak. Geçişten önce oyuncunun açtığı anlamlı konuşmaya uygun NPC’den somut karşılık ver; kalkış hazırsa bekletme, gerekirse yolda karşılık ver. Oyuncunun yanıtını yazma. Açık söz ve sonuçları continuityPatch ile tut (protokol/YAZIM.md).',
  'writingAid.npcVoices: son turlarda konuşan NPC\'lerin son replikleri; aynı NPC\'yi aynı ses, kelime dağarcığı ve tavırla sürdür. NPC oyuncunun son sözüne veya hamlesine karşılık versin. Verilmiş görev bilgisini yalnız sorulursa veya koşul değişirse aç. Duygusal/kritik NPC repliklerinde isteğe bağlı mood ("gergin|öfkeli|korkmuş|alaycı|sıcak|kararlı|yaralı") ver: portre atmosferi + TTS tonu uyarlanır. writingAid.balance: son zarların başarı oranı ve DC dağılımı. Zorluğu somut engel belirler.',
  'writingAid.cast içindeki tutsaklar için kişisel çıkarı, bilgiyi paylaşma koşulunu ve varsa gerçek fırsatı değerlendir. İşbirliğini cooperation, tutsaklığı custody ile kaydet. Olumlu güven artışında oyuncunun gözlemlediği trustReason yaz. Güncel gözlemi currentNotes alanında kısa tut.',
  'Nöbetçi kaçış girişimini görürse ekibi beklemeden müdahale eder. Sonucu sen belirleyip npcCustodyPatch.intercept içine { npcId, witness, outcome: stopped|escaped } yaz. Başarılı gizli kaçışı escape, sonradan fark eden nöbetçiyi notice ile kaydet. Ekip haberi alabiliyorsa report: [{ npcId, text }] ile repliği ilet. Ekip kendi fark ederse reveal: [{ npcId, evidenceId }] kullan.',
  'writingAid: quietPlayers (son turlarda adı geçmeyenler → bu turda öne çıkar), recentOpenings (bu kalıplarla açma), habits (tekrar eden davranış → uygun NPC karakterin davranışına, oyuncunun kendisine değil, kendi üslubuyla takılabilir/tepki verebilir; gerilimli dram anında değil, dozunda; mümkünse mekanik bir sonuç da bağla).',
  'gmNotes alanındaki uyarılar bir önceki cevabındaki hatalardır; bu cevapta düzelt. "üslup" notları yazım kalitesi içindir.',
  'Zar paketi özet sonuçları (rollFormat: "summary") ve değişen durum alanlarını taşır. Kadro, NPC kartları ve tetikleyiciler için contextMode ile değişiklik alanlarını uygula (protokol/MEKANIK.md). Tam hesap dökümü: --rolls [id]; tam bağlam: --context (node bridge/wait-for-turn.mjs). Sonraki paket için needContext: true; kural özeti için needBrief: true.'
];

export const GM_BRIEF_SHORT = () => [
  `Protokol v${CURRENT_VERSION} · PLANLA → YAZ → DENETLE: aktif hedef / kalıcı sonuç / oyuncu inisiyatifi; kriz zorunlu değil. NPC son söze veya hamleye karşılık verir. Görev bilgisi sorulduğunda ya da koşul değiştiğinde verilir. Taslağı campaign/outbox/drafts/ içine yaz, \`node bridge/check-reply.mjs <taslak> --send\` ile gönder. Tam özet için "needBrief": true.`
];

export function briefForPacket(state) {
  const brief = state.gmBriefState || {};
  const legacyKey = typeof brief.key === 'string' ? brief.key : '';
  const separator = legacyKey.lastIndexOf(':');
  const sessionId = brief.sessionId ?? (separator < 0 ? null : legacyKey.slice(0, separator));
  const previousVersion = brief.version ?? (separator < 0 ? null : legacyKey.slice(separator + 1));
  const sameSession = Boolean(state.gmSessionId && sessionId === state.gmSessionId);
  const protocolChanges = sameSession ? protocolChangesSince(previousVersion, CURRENT_VERSION) : undefined;
  const full = !sameSession || brief.requested === true;
  return { mode: full ? 'full' : 'short', protocolChanges };
}

export function acknowledgeGmBrief(state, packet, reply) {
  const previous = state.gmBriefState || {};
  // A later roll request can replace a packet before Neon has answered it.
  if (packet?.requestId === reply.requestId && packet?.sessionId === reply.sessionId
    && (packet?.briefMode === 'full' || packet?.briefMode === 'short')) {
    const requested = reply.needBrief === true || (previous.requested === true && packet.briefMode !== 'full');
    state.gmBriefState = { sessionId: packet.sessionId, version: packet.protocolVersion, ...(requested ? { requested } : {}) };
  } else if (reply.needBrief === true) {
    state.gmBriefState = { ...previous, requested: true };
  }
}

export function compactWritingAid(aid) {
  const out = {};
  for (const [k, v] of Object.entries(aid || {})) {
    if (v == null || (Array.isArray(v) && !v.length) || k === 'reminder') continue;
    out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Remove redundant dialogue copies from the final packet, after context changes are selected. */
export function dedupeNpcLines(aid, codexNpcs) {
  if (!aid) return aid;
  const idsByName = new Map();
  for (const npc of Array.isArray(codexNpcs) ? codexNpcs : []) {
    const name = npcKey(npc?.name);
    if (name && npc.id) idsByName.set(name, idsByName.has(name) ? null : npc.id);
  }
  const speakerKey = (npcId, speaker) => {
    const name = npcKey(speaker);
    const id = npcId || idsByName.get(name);
    return id ? `id:${id}` : name ? `speaker:${name}` : null;
  };
  const sent = new Map();
  const include = (key, raw, { check = true } = {}) => {
    if (!key || typeof raw !== 'string') return true;
    const text = raw.replace(/\s+/gu, ' ').trim();
    if (!text) return true;
    const lines = sent.get(key) || new Set();
    // Voice memory keeps the first chunk of a long line. The longer scene excerpt covers it.
    if (check && (lines.has(text) || (raw.length === NPC_LINE_LIMIT && [...lines].some((line) => line.startsWith(text))))) return false;
    lines.add(text);
    sent.set(key, lines);
    return true;
  };
  for (const entry of aid.continuity?.recent || []) {
    if (entry.type === 'npc' || entry.type === 'broadcast') include(speakerKey(entry.npcId, entry.speaker), entry.text, { check: false });
  }

  const keepCastLine = (entry) => {
    const { lastLine, ...profile } = entry;
    return include(speakerKey(entry.id, entry.name), lastLine) ? entry : profile;
  };
  const cast = aid.cast?.map(keepCastLine);
  const changes = aid.castChanges;
  const upsert = changes?.upsert.map(keepCastLine).filter((entry) => Object.keys(entry).length > 1);
  const castChanges = upsert?.length || changes?.remove.length ? { upsert, remove: changes.remove } : undefined;
  const npcVoices = aid.npcVoices?.map((voice) => {
    const key = speakerKey(voice.npcId, voice.speaker);
    return { ...voice, lines: voice.lines.filter((line) => !isNpcTaskDialogue(line) && include(key, line)) };
  }).filter((voice) => voice.lines.length);
  return compactWritingAid({ ...aid, cast, castChanges, npcVoices });
}

export function loadoutOf(p) {
  const inv = p.inventory || [];
  const slots = assignLoadoutSlots(inv);
  return {
    weapons: inv
      .filter((i) => typeof i.ammo === 'number' || i.type === 'weapon')
      .map((i) => ({
        id: i.id,
        name: i.name,
        ammo: i.ammo,
        tier: weaponTierOf(i) || 'simple',
        proficient: isProficientWithWeapon(p, i)
      })),
    proficiencies: playerProficiencies(p),
    slots: {
      primary: slots.primary?.id || null,
      sidearm: slots.sidearm?.id || null,
      equipmentUsed: slots.equipment.filter(Boolean).length,
      equipmentMax: 3,
      overflow: slots.overflow.length
    },
    advantageTags: [...new Set(inv.flatMap((i) => itemRule(i)?.advantageTags || []))],
    armor: armorOf(p),
    usableItems: inv.filter((i) => itemRule(i)?.use && i.uses > 0).map((i) => ({ id: i.id, name: i.name, uses: i.uses }))
  };
}
