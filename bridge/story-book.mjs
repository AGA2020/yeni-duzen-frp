// Hikâye Kitabı: oyuncuların gördüğü anlatının kalıcı, sınırsız kaydı ve okunaklı dışa aktarımı.
//
// Akış (feed) yalnızca son 90 kaydı tutar; eski anlatı zamanla silinir. Köprü her herkese açık
// anlatı parçasını campaign/logs/story.jsonl dosyasına da ekler (git-ignored, tarayıcıya sunulmaz).
// YALNIZCA oyuncuların zaten gördüğü şeyler yazılır: anlatı, NPC/yayın replikleri, oyuncu hamleleri,
// sahne başlıkları, "Önceki Bölümde" özetleri, oturum sonu işaretleri. Fısıltı ve gizli bilgi ASLA.
import fs from 'node:fs';
import { parseActionExtras } from './writing-aid.mjs';

export const STORY_KINDS = ['scene', 'narration', 'npc', 'broadcast', 'action', 'recap', 'session'];

/** Akış kaydından kitap kaydı (kitaba girmeyecekse null). */
export function storyRecordFromFeed(entry, turn) {
  if (!entry || !['narration', 'npc', 'broadcast', 'action'].includes(entry.type)) return null;
  const text = String(entry.text || '').trim();
  if (!text) return null;
  return { turn, kind: entry.type, speaker: String(entry.speaker || '').slice(0, 80), text: text.slice(0, 4000) };
}

export function appendStory(file, records) {
  const clean = (records || []).filter((r) => r && STORY_KINDS.includes(r.kind));
  if (!clean.length) return 0;
  const at = new Date().toISOString();
  fs.appendFileSync(file, clean.map((r) => JSON.stringify({ at, ...r })).join('\n') + '\n');
  return clean.length;
}

export function readStory(file) {
  let raw = '';
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const out = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      if (r && STORY_KINDS.includes(r.kind)) out.push(r);
    } catch { /* yarım satır: atla */ }
  }
  return out;
}

// ---------------- dışa aktarım ----------------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STYLE_WORD = { dikkatli: 'dikkatlice', hızlı: 'hızla', sessiz: 'sessizce', gösterişli: 'gösterişle', kurnaz: 'kurnazca' };

function actionParts(text) {
  const { style, speech } = parseActionExtras(text);
  const main = String(text).replace(/\s*\[Tarz:[^\]\n]*\]/u, '').replace(/\n?💬\s*["“][^"”\n]*["”]/u, '').replace(/\s*\[🛡️[^\]]*\]/u, '').trim();
  return { main, style: style ? STYLE_WORD[style] || style : '', speech };
}

/** Kayıtları bölümlere ayırır: her sahne başlığı yeni bölüm, oturum sonu ayraç. */
export function groupChapters(records) {
  const chapters = [];
  let cur = null;
  const open = (title, turn) => {
    cur = { title, turn, items: [] };
    chapters.push(cur);
  };
  for (const r of records) {
    if (r.kind === 'scene') {
      open(r.title || r.text || 'Yeni Sahne', r.turn);
      if (r.subtitle) cur.subtitle = r.subtitle;
      continue;
    }
    if (!cur) open('Başlangıç', r.turn);
    cur.items.push(r);
  }
  return chapters;
}

export function renderStoryMarkdown(records, { title = 'YENİ DÜZEN: İŞGALİN 20. YILI' } = {}) {
  const lines = [`# ${title}`, '', `_Hikâye kitabı · ${new Date().toLocaleDateString('tr-TR')} · ${records.length} kayıt_`, ''];
  for (const ch of groupChapters(records)) {
    lines.push(`## ${ch.title}${typeof ch.turn === 'number' ? ` _(Tur ${ch.turn})_` : ''}`);
    if (ch.subtitle) lines.push(`_${ch.subtitle}_`);
    lines.push('');
    for (const r of ch.items) {
      if (r.kind === 'narration') lines.push(r.text, '');
      else if (r.kind === 'npc' || r.kind === 'broadcast') lines.push(`**${r.speaker || 'NPC'}:** ${r.text}`, '');
      else if (r.kind === 'action') {
        const a = actionParts(r.text);
        lines.push(`> ▸ **${r.speaker}**${a.style ? ` _(${a.style})_` : ''}: ${a.main}${a.speech ? ` — “${a.speech}”` : ''}`, '');
      } else if (r.kind === 'recap') lines.push(`> **${r.title || 'Önceki Bölümde'}**`, `> ${r.text}`, '');
      else if (r.kind === 'session') lines.push('---', `_${r.text}_`, '---', '');
    }
  }
  return lines.join('\n');
}

export function renderStoryHtml(records, { title = 'YENİ DÜZEN: İŞGALİN 20. YILI' } = {}) {
  const chapters = groupChapters(records);
  const body = chapters.map((ch, i) => {
    const items = ch.items.map((r) => {
      if (r.kind === 'narration') return `<p class="nar">${esc(r.text)}</p>`;
      if (r.kind === 'npc' || r.kind === 'broadcast') return `<p class="npc${r.kind === 'broadcast' ? ' bc' : ''}"><b>${esc(r.speaker || 'NPC')}</b> ${esc(r.text)}</p>`;
      if (r.kind === 'action') {
        const a = actionParts(r.text);
        return `<p class="act">▸ <b>${esc(r.speaker)}</b>${a.style ? ` <i>(${esc(a.style)})</i>` : ''}: ${esc(a.main)}${a.speech ? ` <q>${esc(a.speech)}</q>` : ''}</p>`;
      }
      if (r.kind === 'recap') return `<blockquote><b>${esc(r.title || 'Önceki Bölümde')}</b><br>${esc(r.text)}</blockquote>`;
      if (r.kind === 'session') return `<div class="sess">${esc(r.text)}</div>`;
      return '';
    }).join('\n');
    return `<section id="b${i + 1}"><h2>${esc(ch.title)}${typeof ch.turn === 'number' ? ` <small>Tur ${ch.turn}</small>` : ''}</h2>${ch.subtitle ? `<div class="sub">${esc(ch.subtitle)}</div>` : ''}\n${items}</section>`;
  }).join('\n');
  const toc = chapters.map((ch, i) => `<li><a href="#b${i + 1}">${esc(ch.title)}</a></li>`).join('');
  return `<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — Hikâye Kitabı</title>
<style>
body{margin:0;background:#0b1018;color:#d7dde6;font:17px/1.65 Georgia,'Times New Roman',serif}
main{max-width:760px;margin:0 auto;padding:40px 22px 80px}
h1{font:700 1.7rem/1.2 system-ui,sans-serif;letter-spacing:.04em;color:#f5b041;margin:0 0 4px}
.meta{font:0.8rem system-ui,sans-serif;color:#8a96a8;margin-bottom:28px}
nav ol{font:0.9rem system-ui,sans-serif;columns:2;color:#9fb3c8}nav a{color:#7cc4e8;text-decoration:none}
h2{font:700 1.2rem system-ui,sans-serif;color:#7cc4e8;border-bottom:1px solid #22303f;padding-bottom:6px;margin-top:48px}
h2 small{font-weight:400;color:#6b7a8c;font-size:.75rem}.sub{font:italic .9rem system-ui,sans-serif;color:#8a96a8;margin:-6px 0 14px}
.nar{margin:0 0 14px}.npc{margin:0 0 14px;padding-left:12px;border-left:3px solid #f5b041}.npc b{color:#f5b041;font-family:system-ui,sans-serif;font-size:.85rem;display:block}
.bc{border-color:#e74c3c}.bc b{color:#e74c3c}
.act{font:.92rem/1.5 system-ui,sans-serif;color:#9fb3c8;margin:0 0 6px}.act b{color:#cfe3f5}q{font-style:italic}
blockquote{margin:18px 0;padding:12px 16px;background:#121b27;border-left:3px solid #7cc4e8;font-style:italic}
.sess{text-align:center;font:.8rem system-ui,sans-serif;color:#6b7a8c;margin:34px 0;letter-spacing:.08em}
.sess::before,.sess::after{content:'—— ';color:#2c3a4a}.sess::after{content:' ——'}
</style></head><body><main>
<h1>${esc(title)}</h1>
<div class="meta">Hikâye kitabı · ${esc(new Date().toLocaleDateString('tr-TR'))} · ${chapters.length} bölüm · ${records.length} kayıt</div>
${chapters.length > 1 ? `<nav><ol>${toc}</ol></nav>` : ''}
${body || '<p class="nar">Henüz anlatılacak bir şey yok.</p>'}
</main></body></html>
`;
}
