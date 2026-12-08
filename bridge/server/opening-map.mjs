import { openCamp } from '../../docs/camp.js';
import { hasOpeningMap } from '../../docs/client-rules.js';
import { applyTacticalMapPatch } from './battle.mjs';

export function planOpeningMap(state, reply) {
  const pending = state?.openingMapPending;
  const opensCamp = openCamp(reply.campPatch?.open);
  const startsCampaign = state?.pendingGmRequest?.profilePlayerIds?.length;
  if (!pending && !opensCamp && !startsCampaign) return {};

  const patch = reply.tacticalMapPatch;
  const currentTitle = typeof state.scene?.title === 'string' ? state.scene.title.trim() : '';
  const nextTitle = typeof reply.scenePatch?.title === 'string' ? reply.scenePatch.title.trim() : '';
  const title = pending ? currentTitle : nextTitle || currentTitle;
  const oldMap = state.tacticalMapScene !== undefined && state.tacticalMapScene !== (state.scene?.title || null);
  const newCampScene = opensCamp && (title !== currentTitle || oldMap);
  const projected = {
    scene: { ...state.scene, title },
    players: state.players,
    tacticalMap: pending || newCampScene ? null : state.tacticalMap
  };
  applyTacticalMapPatch(projected, patch);

  if (hasOpeningMap(projected.tacticalMap) && (!newCampScene || patch?.replace === true)) {
    return pending ? { map: projected.tacticalMap } : {};
  }
  return { error: opensCamp && !pending
    ? 'Kamp krokisi hazır olmalı. Yeni sahnenin kullanılabilir krokisini campPatch.open ile aynı cevapta tacticalMapPatch (replace: true) olarak gönder.'
    : 'Açılış krokisi hazır olmalı. Sahnenin yerleşimini tacticalMapPatch ile gönder. Başlık veya zemin görseli tek başına yeterli değil.' };
}
