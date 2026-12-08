export function buildSessionAwards(state) {
  const players = Object.values(state?.players || {});
  const statsById = state?.sessionStats?.players || {};
  const window = state?.sessionStats?.window;
  const rows = players.map((p) => {
    const s = statsById[p.id] || {};
    const baseline = window?.baseline?.[p.id];
    const count = (key) => Math.max(0, Number(s[key] || 0) - Number(baseline?.[key] || 0));
    const rolls = count('rolls');
    const successes = count('successes');
    const maxStress = Math.max(Number((window ? window.peakStress?.[p.id] : s.maxStress) || 0), Number(p.stress || 0));
    const successRate = rolls > 0 ? Math.round((successes / rolls) * 100) : null;
    return {
      id: p.id,
      name: p.name || p.id,
      archetype: p.archetype || '',
      portrait: p.portrait || '',
      alive: p.alive !== false,
      hp: p.hp ?? 0,
      maxHp: p.maxHp ?? 12,
      rolls,
      successes,
      successRate,
      nat20: count('nat20'),
      nat1: count('nat1'),
      assists: count('assists'),
      itemsGiven: count('itemsGiven'),
      heals: count('heals'),
      damageTaken: count('damageTaken'),
      maxStress
    };
  });

  const totals = {
    startTurn: window?.startTurn ?? null,
    turns: Number(state?.turnNumber || 0),
    rolls: rows.reduce((a, r) => a + r.rolls, 0),
    successes: rows.reduce((a, r) => a + r.successes, 0),
    nat20: rows.reduce((a, r) => a + r.nat20, 0),
    nat1: rows.reduce((a, r) => a + r.nat1, 0),
    assists: rows.reduce((a, r) => a + r.assists, 0),
    heals: rows.reduce((a, r) => a + r.heals, 0),
    aliveCount: rows.filter((r) => r.alive).length,
    totalPlayers: rows.length,
    codexCount: (state?.codex?.npcs?.length || 0) + (state?.codex?.intel?.length || 0)
  };
  totals.successRate = totals.rolls > 0 ? Math.round((totals.successes / totals.rolls) * 100) : null;

  const pickBest = (list, scoreFn, minScore = 1) => {
    let best = null;
    let bestVal = minScore - 0.001;
    for (const r of list) {
      const v = scoreFn(r);
      if (v > bestVal) {
        bestVal = v;
        best = r;
      }
    }
    return best;
  };

  const awards = [];
  const sharp = pickBest(rows, (r) => r.nat20 * 100 + (r.rolls >= 3 ? (r.successRate || 0) : 0), 1);
  if (sharp && (sharp.nat20 > 0 || (sharp.rolls >= 3 && sharp.successRate >= 50))) {
    awards.push({
      id: 'sharp_hand',
      icon: '🎯',
      title: 'Keskin El',
      cls: 'amber',
      playerId: sharp.id,
      playerName: sharp.name,
      detail: sharp.nat20 > 0
        ? `${sharp.nat20} Doğal 20 · ${sharp.successes}/${sharp.rolls} başarı (%${sharp.successRate ?? 0})`
        : `${sharp.successes}/${sharp.rolls} başarılı zar (%${sharp.successRate})`
    });
  }

  const cursed = pickBest(rows, (r) => r.nat1, 1);
  if (cursed) {
    awards.push({
      id: 'cursed_dice',
      icon: '💀',
      title: 'Lanetli Zar',
      cls: 'red',
      playerId: cursed.id,
      playerName: cursed.name,
      detail: `${cursed.nat1} Doğal 1 (Kritik Hata) ile masaya soğuk ter döktürdü`
    });
  }

  const teamSpirit = pickBest(rows, (r) => r.assists * 2 + r.itemsGiven, 1);
  if (teamSpirit) {
    const parts = [];
    if (teamSpirit.assists) parts.push(`${teamSpirit.assists} destek`);
    if (teamSpirit.itemsGiven) parts.push(`${teamSpirit.itemsGiven} eşya paylaşımı`);
    awards.push({
      id: 'team_spirit',
      icon: '🤝',
      title: 'Takım Ruhu',
      cls: 'cyan',
      playerId: teamSpirit.id,
      playerName: teamSpirit.name,
      detail: parts.join(' · ')
    });
  }

  const ironNerve = pickBest(rows.filter((r) => r.alive), (r) => r.damageTaken * 2 + r.maxStress, 4);
  if (ironNerve) {
    awards.push({
      id: 'iron_nerve',
      icon: '🛡️',
      title: 'Demir Sinir',
      cls: 'green',
      playerId: ironNerve.id,
      playerName: ironNerve.name,
      detail: `${ironNerve.damageTaken} hasar · tepe ${ironNerve.maxStress} stresle ayakta kaldı`
    });
  }

  const lifesaver = pickBest(rows, (r) => r.heals, 1);
  if (lifesaver) {
    awards.push({
      id: 'lifesaver',
      icon: '🩹',
      title: 'Hayat Kurtaran',
      cls: 'green',
      playerId: lifesaver.id,
      playerName: lifesaver.name,
      detail: `${lifesaver.heals} tıbbi müdahale ile ekibi ayakta tuttu`
    });
  }

  return { totals, awards, rows };
}

export function formatSessionSummaryDiscord(state) {
  const { totals, awards, rows } = buildSessionAwards(state);
  const title = state?.campaignTitle || 'YENİ DÜZEN: İŞGALİN 20. YILI';
  const scene = state?.scene?.title || 'Sektör 04';
  const lines = [
    `🏁 **${title} — OTURUM KARNESİ**`,
    `📍 Sahne: **${scene}** · ${totals.startTurn === null ? `Kampanya toplamı · Tur #${totals.turns}` : `Oturum · Tur #${totals.startTurn}–${totals.turns}`} · Hayatta: **${totals.aliveCount}/${totals.totalPlayers}**`,
    `🎲 Zarlar: **${totals.rolls}** (Başarı: **%${totals.successRate ?? 0}** · 🌟 ${totals.nat20} Doğal 20 · 💀 ${totals.nat1} Doğal 1)`
  ];
  if (awards.length) {
    lines.push('', totals.startTurn === null ? '🏆 **KAMPANYA ÖDÜLLERİ**' : '🏆 **GECE ÖDÜLLERİ**');
    for (const a of awards) {
      lines.push(`${a.icon} **${a.title}** — ${a.playerName} (${a.detail})`);
    }
  }
  if (rows.length) {
    lines.push('', '🪖 **EKİP DÖKÜMÜ**');
    for (const r of rows) {
      const rateStr = r.rolls > 0 ? `${r.successes}/${r.rolls} (%${r.successRate})` : 'zar yok';
      lines.push(`• **${r.name}** — ${r.alive ? `HP ${r.hp}/${r.maxHp}` : '💀 KIA'} · Zar: ${rateStr}${r.assists ? ` · 🤝 ${r.assists}` : ''}`);
    }
  }
  return lines.join('\n');
}
