// Prueft das Bearbeiten von WKT-Geometrien (src/views/lib/wktEdit.js):
// Unberuehrtes kommt zeichengenau zurueck, Bewegtes in der Genauigkeit der
// Quelle, Ringe bleiben geschlossen, Hoehen bleiben erhalten, und die
// Beispieldaten ueberstehen den Weg hin und zurueck vollstaendig.
//
//   node tests/fixtures/run-wkt-edit-check.mjs

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const L = (p) => pathToFileURL(path.join(ROOT, 'src/views/lib', p)).href
const { parseWktForEdit, writeWkt, moveVertex, insertVertex, removeVertex, midpoints, toCoordinates } = await import(L('wktEdit.js'))
const { parseWkt, looksLikeWkt } = await import(L('wkt.js'))

let failures = 0
const check = (ok, msg, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}${!ok && detail ? `\n         ${detail}` : ''}`)
  if (!ok) failures++
}

// ---- round trip: nothing touched, nothing changed ------------------------------
const samples = [
  'POINT (16.4161357 48.2030383)',
  'POINT Z (608123.45 5341234.50 157.31)',
  'LINESTRING (0 0, 10 0, 10 10)',
  'POLYGON ((0 0, 10 0, 10 10, 0 10, 0 0), (2 2, 3 2, 3 3, 2 2))',
  'Polygon((0 0,4 0,4 4,0 0))',
  'MULTIPOINT (1 2, 3 4)',
  'MULTIPOINT ((1 2), (3 4))',
  'MULTILINESTRING ((0 0, 1 1), (2 2, 3 3))',
  'MULTIPOLYGON Z (((0 0 1, 4 0 1, 4 4 2, 0 0 1)), ((10 10 5, 14 10 5, 14 14 6, 10 10 5)))',
  'MULTIPOLYGON (((0 0, 4 0, 4 4, 0 0), (1 1, 2 1, 2 2, 1 1)), ((10 10, 14 10, 14 14, 10 10)))',
  // Separators differ by level -- as in real exports: ", " between points, "," between polygons.
  'MultiPolygon Z (((0 0 1, 4 0 1, 4 4 2, 0 0 1)),((10 10 5, 14 10 5, 14 14 6, 10 10 5)))',
  'Point ZM (530150.06184913287870586 4198901.19473991077393293 34.66989999999999839 0)',
]
const unchanged = samples.filter((w) => writeWkt(parseWktForEdit(w)) !== w)
check(!unchanged.length, `${samples.length} geometries of every kind written back character for character`, unchanged.join(' | '))

// The example data, all of it.
const example = JSON.parse(fs.readFileSync(path.join(ROOT, '0_exampleData/GraphExplorer_Example.json'), 'utf8'))
let total = 0
const broken = []
for (const [id, n] of Object.entries(example.nodes)) {
  for (const [k, v] of Object.entries(n.a || {})) {
    if (!looksLikeWkt(v)) continue
    total++
    const model = parseWktForEdit(v)
    if (!model || writeWkt(model) !== v) broken.push(`${id} ${k}`)
  }
}
check(total > 0 && !broken.length, `all ${total} geometries of the example data survive reading and writing unchanged`, broken.slice(0, 3).join(', '))

// ---- editing ---------------------------------------------------------------------------
{
  const m = parseWktForEdit('POLYGON ((0.00 0.00, 10.00 0.00, 10.00 10.00, 0.00 10.00, 0.00 0.00))')
  check(m.paths[0].vertices.length === 4 && m.paths[0].closed, 'a closed ring is held open: 4 vertices, not 5')

  const moved = writeWkt(moveVertex(m, 0, 0, -1.234567, -1))
  check(moved === 'POLYGON ((-1.23 -1.00, 10.00 0.00, 10.00 10.00, 0.00 10.00, -1.23 -1.00))',
    'moving the first vertex moves the closing one with it, in the source\'s two decimals', moved)

  const inserted = writeWkt(insertVertex(m, 0, 3, 0, 5))
  check(inserted === 'POLYGON ((0.00 0.00, 10.00 0.00, 10.00 10.00, 0.00 10.00, 0.00 5.00, 0.00 0.00))',
    'a vertex inserted after the last goes before the closing one', inserted)

  const removed = writeWkt(removeVertex(m, 0, 1))
  check(removed === 'POLYGON ((0.00 0.00, 10.00 10.00, 0.00 10.00, 0.00 0.00))', 'removing a vertex keeps the ring closed', removed)
  const triangle = removeVertex(m, 0, 1)
  check(removeVertex(triangle, 0, 0) === triangle, 'a ring of three vertices keeps them — a polygon needs three')

  check(midpoints(m).length === 4 && midpoints(m)[3].x === 0 && midpoints(m)[3].y === 5, 'a ring has a midpoint on its closing segment too')
}
{
  const m = parseWktForEdit('POINT Z (608123.45 5341234.50 157.31)')
  check(writeWkt(moveVertex(m, 0, 0, 608130, 5341240.123)) === 'POINT Z (608130.00 5341240.12 157.31)',
    'a moved point keeps its height as written')
  const line = parseWktForEdit('LINESTRING Z (0 0 10, 10 0 20)')
  check(writeWkt(insertVertex(line, 0, 0, 5, 0)) === 'LINESTRING Z (0 0 10, 5 0 15, 10 0 20)',
    'an inserted vertex gets the mean height of its neighbours')
  check(removeVertex(line, 0, 0) === line, 'a line keeps its two vertices')
}
{
  const m = parseWktForEdit('MULTIPOLYGON (((0 0, 4 0, 4 4, 0 0)), ((10 10, 14 10, 14 14, 10 10)))')
  const out = writeWkt(moveVertex(m, 1, 2, 15, 15))
  check(out === 'MULTIPOLYGON (((0 0, 4 0, 4 4, 0 0)), ((10 10, 14 10, 15 15, 10 10)))', 'in a multipolygon only the part edited changes', out)
  const geo = toCoordinates(m)
  const parsed = parseWkt(writeWkt(m))
  check(JSON.stringify(geo) === JSON.stringify(parsed), 'what the editor draws is what the map would read')
}
check(parseWktForEdit('GEOMETRYCOLLECTION (POINT (1 2))') === null && parseWktForEdit('POINT EMPTY') === null && parseWktForEdit('POINT (1 2) · POINT (3 4)') === null,
  'what it cannot edit faithfully it does not take on')

console.log(failures ? `\n${failures} FAILURE(S)` : '\n[done]')
process.exit(failures ? 1 : 0)
