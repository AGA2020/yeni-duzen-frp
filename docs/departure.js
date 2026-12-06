// v4.71: Kalkış noktası ve geçiş kartı (4 Aralık incelemesi 12).
// 4 Aralık Tur 26→27: oyuncular "kaydedip çıkalım" dedi, GM sahneyi bir hamlede atladı; ekibin yarısı daha
// avludaydı. Artık GM bir kalkış noktası açar (araç ya da çıkış), herkes "🚐 Bin" der, köprü sayar;
// herkes binince geçiş yapılır. Herkes binmeden sahne değişirse GM uyarılır (zorunlu geçiş hariç).
// Saf modül: köprü de tarayıcı da kullanır; hiçbir modülü içe aktarmaz.

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** GM'in departurePatch.open'ından kalkış noktası; geçersizse null. */
export function openDeparture(raw, turn = 0, props = []) {
  if (!raw || typeof raw !== 'object') return null;
  const label = clip(raw.label, 80);
  if (!label) return null;
  const propId = clip(raw.propId, 48);
  const prop = propId ? (Array.isArray(props) ? props : []).find((p) => p?.id === propId) : null;
  return {
    id: `dep_${turn}_${Math.random().toString(36).slice(2, 6)}`,
    label,
    ...(clip(raw.destination, 80) ? { destination: clip(raw.destination, 80) } : {}),
    ...(prop ? { propId: prop.id } : {}),
    boarded: [],
    openedTurn: turn
  };
}

/** Binmesi beklenenler: canlı ve masada (AFK değil) oyuncular. */
export function departureEligible(players) {
  return Object.values(players || {}).filter((p) => p?.id && p.alive !== false && !p.afk);
}

export function hasBoarded(dep, playerId) {
  return Boolean(playerId) && Array.isArray(dep?.boarded) && dep.boarded.includes(playerId);
}

/** { boarded: [{id,name}], missing: [{id,name}], total, ready } */
export function departureStatus(dep, players) {
  const eligible = departureEligible(players);
  const set = new Set(Array.isArray(dep?.boarded) ? dep.boarded : []);
  const boarded = eligible.filter((p) => set.has(p.id)).map((p) => ({ id: p.id, name: p.name || p.id }));
  const missing = eligible.filter((p) => !set.has(p.id)).map((p) => ({ id: p.id, name: p.name || p.id }));
  return { boarded, missing, total: eligible.length, ready: eligible.length > 0 && missing.length === 0 };
}

/** Bin / in. Döner: { ok, changed, error? } — kalkış yoksa ya da oyuncu binemiyorsa hata. */
export function setBoarded(dep, players, playerId, board) {
  if (!dep) return { ok: false, error: 'Açık bir kalkış noktası yok.' };
  const p = players?.[playerId];
  if (!p || p.alive === false) return { ok: false, error: 'Bu karakter binemez.' };
  const list = Array.isArray(dep.boarded) ? dep.boarded : [];
  const has = list.includes(playerId);
  if (board && !has) dep.boarded = [...list, playerId];
  else if (!board && has) dep.boarded = list.filter((id) => id !== playerId);
  else return { ok: true, changed: false };
  return { ok: true, changed: true };
}

/** Kalkış bandı: { text, isBoarded, ready } */
export function departureBanner(dep, players, myId) {
  if (!dep) return null;
  const s = departureStatus(dep, players);
  const where = `${dep.label}${dep.destination ? ` → ${dep.destination}` : ''}`;
  const waiting = s.missing.length ? ` · bekleniyor: ${s.missing.map((m) => m.name).join(', ')}` : '';
  return {
    text: s.ready ? `🚐 ${where} · Herkes bindi (${s.boarded.length}/${s.total}) — GM yola çıkarıyor` : `🚐 KALKIŞ: ${where} · Binenler ${s.boarded.length}/${s.total}${waiting}`,
    isBoarded: hasBoarded(dep, myId),
    ready: s.ready
  };
}

/** Geçiş kartı metni: "10 dakika sonra" → { text, title }; boşsa null. */
export function cleanTransition(raw, title) {
  const text = clip(raw, 60);
  return text ? { text, title: clip(title, 80) } : null;
}
