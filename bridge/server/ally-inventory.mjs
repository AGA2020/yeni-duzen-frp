import { applyTacticalMapPatch } from './battle.mjs';

const itemNames = new Map([['grenade', 'El Bombası'], ['smoke', 'Duman Bombası']]);

function alliedTokens(state) {
  const tokens = state?.tacticalMap?.tokens;
  const players = state?.players || {};
  return Array.isArray(tokens)
    ? tokens.filter((token) => token?.side === 'ally' && token.id && !Object.hasOwn(players, token.id))
    : [];
}

function itemsOf(state, id) {
  const stock = state?.allyInventories;
  return stock && Object.hasOwn(stock, id) && Array.isArray(stock[id]) ? stock[id] : [];
}

export function allyInventoryForPacket(state) {
  return Object.fromEntries(alliedTokens(state).map((token) => [token.id, itemsOf(state, token.id)]));
}

export function showAllyInventories(state) {
  const allies = alliedTokens(state).filter((token) => !token.hidden);
  if (!allies.length) return state;
  const visible = new Set(allies);
  const tm = state.tacticalMap;
  const tokens = tm.tokens.map((token) => visible.has(token)
    ? { ...token, inventory: itemsOf(state, token.id).map(({ id, name, uses }) => ({ id, name, uses })) }
    : token);
  return { ...state, tacticalMap: { ...tm, tokens } };
}

/** Validate and tally the complete reply before any part of it reaches the table. */
export function planAllyInventory(state, reply) {
  if (!Object.hasOwn(reply, 'npcInventoryPatch')) return {};
  const patch = reply.npcInventoryPatch;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { error: 'npcInventoryPatch, add ve use dizilerini içeren bir nesne olmalı.' };
  }
  for (const [key, entries] of Object.entries(patch)) {
    if (!['add', 'use'].includes(key) || !Array.isArray(entries)) {
      return { error: `npcInventoryPatch.${key} geçersiz. add ve use dizi olmalı.` };
    }
  }
  const { add = [], use = [] } = patch;
  if (!add.length && !use.length) return {};

  const after = { ...state };
  applyTacticalMapPatch(after, reply.tacticalMapPatch);
  const allies = new Map([...alliedTokens(after), ...alliedTokens(state)].map((token) => [token.id, token]));
  const inventories = new Map(Object.entries(structuredClone(state?.allyInventories || {})));
  for (const [entries, adding] of [[add, true], [use, false]]) {
    for (const entry of entries) {
      const { npcId, itemId } = entry || {};
      const npc = allies.get(npcId);
      if (!npc) return { error: `npcInventoryPatch: "${npcId || '?'}" krokide bir dost NPC olmalı.` };
      if (typeof itemId !== 'string' || !itemId || itemId.trim() !== itemId || itemId.length > 48) {
        return { error: 'npcInventoryPatch: itemId 1–48 karakterlik bir eşya kimliği olmalı.' };
      }
      if (!inventories.has(npcId)) inventories.set(npcId, []);
      const inventory = inventories.get(npcId);
      const index = inventory.findIndex((item) => item.id === itemId);
      const item = inventory[index];
      const name = item?.name || itemNames.get(itemId) || itemId;
      if (adding) {
        const uses = (item?.uses ?? 0) + entry.uses;
        if (!Number.isSafeInteger(entry.uses) || entry.uses < 1 || !Number.isSafeInteger(uses)) {
          return { error: `npcInventoryPatch.add: ${npc.label || npcId} için uses pozitif bir tam sayı olmalı.` };
        }
        if (item) item.uses = uses;
        else {
          const customName = typeof entry.name === 'string' ? entry.name.trim().slice(0, 72) : '';
          inventory.push({ id: itemId, name: itemNames.get(itemId) || customName || itemId, uses });
        }
      } else {
        if (npc.alive === false || (npc.hp ?? 1) <= 0) {
          return { error: `npcInventoryPatch.use: ${npc.label || npcId} eşya kullanacak durumda değil.` };
        }
        if (!item || item.uses <= 0) {
          return { error: `npcInventoryPatch.use: ${npc.label || npcId} — ${name} stoku 0. Eşyayı ve sonuçlarını cevaptan çıkar.` };
        }
        if (--item.uses === 0) inventory.splice(index, 1);
      }
    }
  }
  return { inventories: Object.fromEntries(inventories) };
}
