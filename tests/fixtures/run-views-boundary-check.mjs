// Prueft die Grenze von src/views/: Nichts darin darf etwas ausserhalb des
// Ordners importieren (npm-Pakete ausgenommen). Der OntoGraphNavigator fuehrt
// eine Kopie genau dieses Ordners -- ein Import nach draussen funktioniert
// hier weiter und bricht erst dort, wo ihn niemand erwartet.
//
// Ausserdem: Kein Stylesheet der Ansichten darf globale Element- oder
// :root-Regeln setzen; die Ansichten stehen dort neben fremden Seiten.
//
//   node tests/fixtures/run-views-boundary-check.mjs

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const VIEWS = path.join(ROOT, 'src/views')

let failures = 0
const check = (ok, msg, details = []) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`)
  for (const d of details.slice(0, 10)) console.log(`         ${d}`)
  if (!ok) failures++
}

const files = []
;(function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    if (fs.statSync(p).isDirectory()) walk(p)
    else files.push(p)
  }
})(VIEWS)

const leaving = []
for (const file of files.filter((f) => /\.(js|jsx|mjs)$/.test(f))) {
  const text = fs.readFileSync(file, 'utf8')
  for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
    const target = path.resolve(path.dirname(file), m[1])
    if (!target.startsWith(VIEWS + path.sep) && target !== VIEWS) leaving.push(`${path.relative(ROOT, file)} -> ${m[1]}`)
  }
}
check(!leaving.length, `src/views imports nothing outside itself (${files.length} files)`, leaving)

const globalCss = []
for (const file of files.filter((f) => f.endsWith('.css'))) {
  const text = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  for (const m of text.matchAll(/(^|})\s*([^{}@]+)\{/g)) {
    for (const sel of m[2].split(',').map((s) => s.trim())) {
      // Allowed: class/id-led selectors, element.class, :where(.ge-root) …,
      // and the steps of a @keyframes block.
      if (/^(\.|#|:where\(\.ge-root\)|[a-z][a-z0-9]*\.)/.test(sel)) continue
      if (/^(from|to|[\d.]+%)$/.test(sel)) continue
      globalCss.push(`${path.relative(ROOT, file)}: ${sel}`)
    }
  }
}
check(!globalCss.length, 'views.css sets no global element or :root rules', globalCss)

console.log(failures ? `\n${failures} FAILURE(S)` : '\n[done]')
process.exit(failures ? 1 : 0)
