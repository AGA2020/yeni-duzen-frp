// Testler için ortak yardımcı (test dosyası değil: *.test.mjs kalıbına uymaz).
import fs from 'node:fs';
import path from 'node:path';

// Bağımlılıksız çapraz referans denetimi: bir modülün dışa aktardığı ad başka bir modülde kullanılıyorsa
// orada içe aktarılmış olmalı (yoksa tarayıcıda ReferenceError). Yorumlar ve metinler ayıklanır.
export function crossModuleProblems(dir, fileList, read = (f) => fs.readFileSync(path.join(dir, f), 'utf8')) {
  const strip = (src) => src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
    .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''");
  const exportsOf = new Map(fileList.map((f) => [f, [...read(f).matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1])]));
  const problems = [];
  for (const f of fileList) {
    const raw = read(f);
    const src = strip(raw);
    const imported = new Set([...raw.matchAll(/import\s*\{([^}]*)\}\s*from/g)].flatMap((m) => m[1].split(',').map((s) => s.trim().split(/\s+as\s+/).pop())));
    const dynamic = new Set([...raw.matchAll(/import\(\s*['"]\.\/([^'"?]+)['"]/g)].map((m) => m[1]));
    const own = new Set(exportsOf.get(f));
    for (const [g, names] of exportsOf) {
      if (g === f || dynamic.has(g)) continue;
      for (const n of names) {
        if (own.has(n) || imported.has(n)) continue;
        const re = n === '$' ? /(?<![\w$.])\$\(/ : new RegExp(`(?<![.\\w$])${n.replace(/\$/g, '\\$')}(?![\\w$])`);
        // Nesne anahtarı ({ gmNotes: … }, `, gmNotes:`) değişken kullanımı değildir
        const global = new RegExp(re.source, 'g');
        const used = [...src.matchAll(global)].some((m) => {
          const before = src.slice(0, m.index).trimEnd().slice(-1);
          const after = src.slice(m.index + m[0].length).trimStart();
          return !((before === '{' || before === ',') && after.startsWith(':') && !after.startsWith('::'));
        });
        if (used) problems.push(`${f}: "${n}" (${g}) içe aktarılmadan kullanılıyor`);
      }
    }
  }
  return problems;
}

