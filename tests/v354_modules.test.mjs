// docs/ tarayıcı modülleri: import map bütünlüğü ve sürüm senkronu.
// Bir modül import map'te yoksa ya da farklı ?v= ile yüklenirse tarayıcı aynı dosyanın iki kopyasını
// çalıştırabilir (durum ikiye bölünür) veya GitHub Pages önbelleğinden eski bir modül gelebilir.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRENT_VERSION } from '../docs/changelog.js';

const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const html = fs.readFileSync(path.join(DOCS, 'index.html'), 'utf8');
const modules = fs.readdirSync(DOCS).filter((f) => f.endsWith('.js'));

function importMap() {
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(m, 'index.html içinde importmap olmalı');
  return JSON.parse(m[1]).imports;
}

test('her docs modülü import map\'te ve güncel sürümle', () => {
  const map = importMap();
  for (const f of modules.filter((x) => x !== 'app.js')) {
    assert.equal(map[`./${f}`], `./${f}?v=${CURRENT_VERSION}`, `${f} import map'te güncel sürümle olmalı`);
  }
  for (const key of Object.keys(map)) {
    assert.ok(fs.existsSync(path.join(DOCS, key.replace(/^\.\//, ''))), `${key} için dosya yok`);
  }
  assert.match(html, new RegExp(`src="app\\.js\\?v=${CURRENT_VERSION.replace('.', '\\.')}"`));
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('src="app.js'), 'importmap modül betiğinden önce gelmeli');
});

test('modüller birbirini yalnız sürümsüz göreli yolla içe aktarır (sürümü import map verir)', () => {
  const map = importMap();
  for (const f of modules) {
    const src = fs.readFileSync(path.join(DOCS, f), 'utf8');
    for (const m of src.matchAll(/(?:from\s+|import\s*\()\s*['"](\.[^'"]+)['"]/g)) {
      const spec = m[1];
      assert.ok(!spec.includes('?'), `${f}: "${spec}" sürüm sorgusu içermemeli`);
      assert.ok(map[spec], `${f}: "${spec}" import map'te yok`);
    }
  }
});

test('giriş noktası ince kalır; app.js\'i hiçbir modül içe aktarmaz', () => {
  const entry = fs.readFileSync(path.join(DOCS, 'app.js'), 'utf8');
  assert.ok(entry.length < 2000, 'app.js yalnızca giriş noktası olmalı; kodu modüllere koy');
  for (const f of modules.filter((x) => x !== 'app.js')) {
    assert.doesNotMatch(fs.readFileSync(path.join(DOCS, f), 'utf8'), /from\s+['"]\.\/app\.js['"]/, `${f} app.js'i içe aktarmamalı`);
  }
});

test('modül başına makul boyut (dev dosya geri dönmesin)', () => {
  for (const f of modules) {
    const size = fs.statSync(path.join(DOCS, f)).size;
    assert.ok(size < 90_000, `${f} ${Math.round(size / 1024)} KB; 90 KB'ı aşan modülü böl`);
  }
});

// Bağımlılıksız çapraz referans denetimi: bir modülün dışa aktardığı ad başka bir modülde kullanılıyorsa
// orada içe aktarılmış olmalı (yoksa tarayıcıda ReferenceError). Yorumlar ve metinler ayıklanır.
function crossModuleProblems(dir = DOCS, fileList = modules, read = (f) => fs.readFileSync(path.join(dir, f), 'utf8')) {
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
        if (re.test(src)) problems.push(`${f}: "${n}" (${g}) içe aktarılmadan kullanılıyor`);
      }
    }
  }
  return problems;
}

test('modüller arası kullanılan her ad içe aktarılmış (ReferenceError koruması)', () => {
  assert.deepEqual(crossModuleProblems(), []);
});

test('çapraz referans denetimi eksik içe aktarmayı gerçekten yakalar', () => {
  const fake = {
    'a.js': "export function renderAll() {}\nexport const $ = (id) => id;\n",
    'b.js': "import { $ } from './a.js';\nexport function go() { renderAll(); return $('x') + `${1}`; }\n"
  };
  const problems = crossModuleProblems(null, Object.keys(fake), (f) => fake[f]);
  assert.deepEqual(problems, ['b.js: "renderAll" (a.js) içe aktarılmadan kullanılıyor']);
});
