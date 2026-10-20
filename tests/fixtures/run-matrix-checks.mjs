// Prueft die Matrix-Pruefungen (src/views/lib/matrixChecks.js) und die
// Beziehungs-Hilfen aus src/views/lib/harrisMatrix.js an kleinen, gezielt
// gebauten Matrizen und an den Beispieldaten.
//
//   node tests/fixtures/run-matrix-checks.mjs

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const L = (p) => pathToFileURL(path.join(ROOT, 'src/views/lib', p)).href
const { checkMatrix } = await import(L('matrixChecks.js'))
const { buildSequence, qualifierVocabulary, relationBetween, detectDotOneProperties, RELATION_KINDS, statementsOf } = await import(L('harrisMatrix.js'))

let failures = 0
const check = (ok, msg, detail = '') => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}${!ok && detail ? `\n         ${detail}` : ''}`)
  if (!ok) failures++
}
const P = 'http://ex/AP11'
const node = (o) => ({ l: '', t: 'SU', a: {}, o, i: {} })
const graphOf = (spec) => {
  const nodes = {}
  for (const [id, o] of Object.entries(spec)) nodes[id] = { ...node(o), l: id }
  return { nodes }
}
const run = (graph) => {
  const ids = Object.keys(graph.nodes)
  return checkMatrix(ids, (id) => graph.nodes[id].l, buildSequence(graph, ids, P))
}
const types = (r) => r.issues.map((i) => i.type).sort().join(',')

// A clean sequence: A above B above C.
{
  const g = graphOf({ A: { [`${P}#dot1:above`]: ['B'] }, B: { [`${P}#dot1:above`]: ['C'] }, C: {} })
  const r = run(g)
  check(r.issues.length === 0, 'a clean sequence has no findings', types(r))
}
// Cycle.
{
  const g = graphOf({ A: { [`${P}#dot1:above`]: ['B'] }, B: { [`${P}#dot1:above`]: ['C'] }, C: { [`${P}#dot1:above`]: ['A'] } })
  const r = run(g)
  check(r.counts.error === 1 && r.issues[0].type === 'cycle' && r.issues[0].nodeIds.length === 3, 'a cycle of three is one error naming all three', types(r))
}
// Contradiction: A above B above C, but A contemporary with C.
{
  const g = graphOf({
    A: { [`${P}#dot1:above`]: ['B'], [`${P}#dot1:contemporary with`]: ['C'] },
    B: { [`${P}#dot1:above`]: ['C'] },
    C: {},
  })
  const r = run(g)
  check(r.issues.some((i) => i.type === 'contradiction' && /C lies below A/.test(i.message)), 'contemporary yet one above the other is a contradiction', types(r))
}
// Redundant, unknown, duplicate, isolated.
{
  const g = graphOf({
    A: { [`${P}#dot1:above`]: ['B', 'C'], [`${P}#dot1:schneidet`]: ['D'] },
    B: { [`${P}#dot1:above`]: ['C'] },
    C: {},
    D: {},
    E: {},
  })
  g.nodes.D.l = 'B'
  const r = run(g)
  check(r.issues.some((i) => i.type === 'redundant'), 'A above C is redundant beside A above B above C')
  check(r.issues.some((i) => i.type === 'unknown'), '"schneidet" is a relation of unknown kind (for now)')
  check(r.issues.some((i) => i.type === 'duplicate' && i.nodeIds.length === 2), 'two units called "B" are reported')
  check(r.issues.some((i) => i.type === 'isolated' && i.nodeIds.join() === 'E'), 'a unit without relations is isolated')
}
// A long chain does not exhaust the stack.
{
  const spec = {}
  for (let i = 0; i < 20000; i++) spec[`U${i}`] = i < 19999 ? { [`${P}#dot1:above`]: [`U${i + 1}`] } : {}
  const g = graphOf(spec)
  let ok = true
  try { run(g) } catch { ok = false }
  check(ok, 'a chain of 20,000 units is checked without a stack overflow')
}

// ---- vocabulary and relations ------------------------------------------------------
{
  const de = graphOf({ A: { [`${P}#dot1:ueber`]: ['B'] }, B: { [`${P}#dot1:unter`]: ['A'] } })
  const v = qualifierVocabulary(de, P)
  check(v.higher === 'ueber' && v.lower === 'unter' && v['same-rank'] === 'gleichzeitig' && v.equals === 'entspricht',
    'a German dataset gets German words, also for kinds it does not use yet', JSON.stringify(v))
  const en = qualifierVocabulary(graphOf({ A: { [`${P}#dot1:above`]: ['B'] } }), P)
  check(en.higher === 'above' && en['same-rank'] === 'contemporary with', 'an English one English words')
  check(relationBetween(de, P, 'A', 'B') === 'higher' && relationBetween(de, P, 'B', 'A') === 'lower' && relationBetween(de, P, 'A', 'X') === null,
    'relationBetween reads either side')
  check(RELATION_KINDS.map((k) => k.kind).join() === 'higher,lower,same-rank,equals', 'four kinds offered, in that order')
  const both = graphOf({ A: { [`${P}#dot1:above`]: ['B'], [`${P}#dot1:below`]: ['B'] }, B: {} })
  check(statementsOf(both, P, 'A').map((x) => x.kind).sort().join() === 'higher,lower',
    'statementsOf lists contradicting statements between one pair separately')
}

// ---- phases ----------------------------------------------------------------------------------
{
  const { readPhases, layoutByPhase, defaultPhaseKey } = await import(L('matrixPhases.js'))
  const P10 = 'http://www.cidoc-crm.org/cidoc-crm/P10_falls_within'
  const P120 = 'http://www.cidoc-crm.org/cidoc-crm/P120_occurs_before'
  const g = graphOf({
    A: { [`${P}#dot1:above`]: ['B'], [P10]: ['PH2'] },
    B: { [`${P}#dot1:above`]: ['C'], [P10]: ['PH1'] },
    C: { [P10]: ['PH1'] },
    D: { [`${P}#dot1:above`]: ['A'], [P10]: ['PH1'] },   // an older phase above a younger
    E: { [`${P}#dot1:contemporary with`]: ['C'] },          // no phase; on one level with C
    PH1: { [P120]: ['PH2'] },                                // Phase 1 occurs before Phase 2
    PH2: {},
  })
  g.nodes.PH1.l = 'Phase 1'
  g.nodes.PH2.l = 'Phase 2'
  const units = ['A', 'B', 'C', 'D', 'E']
  check(defaultPhaseKey(g, units) === P10, 'P10 falls within is taken as the phase property')
  const model = readPhases(g, units, P10)
  check(model.phases.map((p) => p.id).join() === 'PH2,PH1' && model.ordered === 'P120', 'phases youngest first, ordered by P120')
  const seq = buildSequence(g, units, P)
  const lay = layoutByPhase(units, model, seq.rankEdges, seq.sameRankEdges, seq.equalsEdges)
  check(lay.lanes.map((l) => l.label).join() === 'Phase 2,Phase 1,No phase' && lay.positions.A.y < lay.positions.B.y && lay.positions.B.y < lay.positions.E.y,
    'lanes stack youngest to oldest, units without a phase last')
  const r = checkMatrix(units, (id) => g.nodes[id].l, seq, { phaseModel: model })
  const types = r.issues.map((i) => i.type)
  check(types.includes('phase_direction') && types.includes('no_phase'), 'an older phase above a younger is an error; a unit without a phase a warning', types.join())
  const byName = readPhases(graphOf({ A: { [P10]: ['X'] }, B: { [P10]: ['Y'] }, X: {}, Y: {} }), ['A', 'B'], P10)
  check(byName.ordered === 'name', 'without P120 the phases are ordered by name')
  const { inGivenOrder } = await import(L('matrixPhases.js'))
  const given = inGivenOrder(readPhases(g, units, P10, [{ id: 'PH3', label: 'Phase 3' }]), [{ id: 'PH3', label: 'Phase 3' }, { id: 'PH2', label: 'Phase 2' }, { id: 'PH1', label: 'Phase 1' }])
  check(given.phases.map((p) => p.id).join() === 'PH3,PH2,PH1' && given.rankOf.get('PH1') === 2,
    'an editor\'s list gives the order, with a phase no unit belongs to yet')
}

// ---- objects and object groups ----------------------------------------------------------------
{
  const { readObjects, defaultObjectKey } = await import(L('matrixObjects.js'))
  const { layoutHarrisMatrix } = await import(L('dagreLayout.js'))
  const P46i = 'http://www.cidoc-crm.org/cidoc-crm/P46i_forms_part_of'
  const g = graphOf({
    A: { [`${P}#dot1:above`]: ['B'], [P46i]: ['W'] },
    B: { [`${P}#dot1:above`]: ['C'] },
    C: { [`${P}#dot1:above`]: ['D'], [P46i]: ['W'] },
    D: { [P46i]: ['R', 'W'] },                         // two objects
    W: { [P46i]: ['BLD'] },
    R: { [P46i]: ['BLD'] },
    BLD: {},
  })
  const units = ['A', 'B', 'C', 'D']
  const key = defaultObjectKey(g, units)
  const m = readObjects(g, units, key)
  check(key === P46i && m.objectOf.get('A') === 'W' && m.objectOf.get('D') === 'R' && m.groupOf.get('W') === 'BLD',
    'objects through P46i, groups through P46i of the objects', JSON.stringify({ key, objectOf: [...m.objectOf], groupOf: [...m.groupOf] }))
  const seq = buildSequence(g, units, P)
  const r = checkMatrix(units, (id) => g.nodes[id].l, seq, { objectModel: m })
  check(r.issues.some((i) => i.type === 'several_objects' && i.nodeIds[0] === 'D'), 'a unit in two objects is a warning')
  const plain = layoutHarrisMatrix(units, seq.rankEdges, seq.sameRankEdges, seq.equalsEdges)
  const lay = layoutHarrisMatrix(units, seq.rankEdges, seq.sameRankEdges, seq.equalsEdges, { objectOf: m.objectOf, groupOf: m.groupOf })
  const box = lay.boxes.find((b) => b.id === 'W' && b.kind === 'object')
  const inBox = (u) => lay.positions[u].x >= box.x && lay.positions[u].x + lay.width <= box.x + box.w
  check(!plain.boxes && inBox('A') && inBox('C') && !inBox('B'), 'the units of "W" kept together in its box, B (no object) outside')
  check(lay.boxes.some((b) => b.id === 'BLD' && b.kind === 'group'), 'and a box for the group')
}

// ---- contemporary units in two objects: each in its own object, on one height --------------
{
  // 001 above 002, 001 contemporary with 003, 003 above 004; objects {001, 002} and {003, 004}, one group.
  const { layoutHarrisMatrix } = await import(L('dagreLayout.js'))
  const ids = ['001', '002', '003', '004']
  const nest = { objectOf: new Map([['001', 'O1'], ['002', 'O1'], ['003', 'O2'], ['004', 'O2']]), groupOf: new Map([['O1', 'G'], ['O2', 'G']]) }
  const lay = layoutHarrisMatrix(ids, [{ source: '002', target: '001' }, { source: '004', target: '003' }], [{ source: '001', target: '003' }], [], nest)
  const p = lay.positions
  check(p['001'].y === p['003'].y && p['002'].y === p['004'].y && p['001'].y < p['002'].y, 'contemporary units of two objects on one height, the lower ones below them', JSON.stringify(p))
  check(p['001'].x === p['002'].x && p['003'].x === p['004'].x && p['001'].x + lay.width < p['003'].x, 'each object a column of its own, side by side', JSON.stringify(p))
  const o1 = lay.boxes.find((b) => b.id === 'O1')
  const o2 = lay.boxes.find((b) => b.id === 'O2')
  check(o1 && o2 && o1.x + o1.w <= o2.x && lay.boxes.some((b) => b.id === 'G' && b.kind === 'group'), 'the frames of the two objects do not overlap; the group frames both', JSON.stringify(lay.boxes))
}

// ---- phases keep the whole matrix's columns (7b) --------------------------------------------
{
  const { layoutByPhase } = await import(L('matrixPhases.js'))
  const { objectBoxes } = await import(L('matrixObjects.js'))
  const { layoutHarrisMatrix } = await import(L('dagreLayout.js'))
  const graph = JSON.parse(fs.readFileSync(path.join(ROOT, '0_exampleData/GraphExplorer_Example.json'), 'utf8'))
  const ids = Object.keys(graph.nodes).filter((id) => graph.nodes[id].t.includes('Stratigraphic_Unit'))
  const seq = buildSequence(graph, ids, detectDotOneProperties(graph, ids)[0])
  const whole = layoutHarrisMatrix(ids, seq.rankEdges, seq.sameRankEdges, seq.equalsEdges)
  const byLabel = (l) => ids.find((id) => graph.nodes[id].l === l)
  // Put into a phase in this order: 3001, 2001, 1001.
  const order = ['SU3001', 'SU2001', 'SU1001'].map(byLabel)
  const phaseOf = new Map(order.map((u) => [u, 'P']))
  const model = { phases: [{ id: 'P', label: 'Phase 1' }], phaseOf }
  const lay = layoutByPhase(ids, model, seq.rankEdges, seq.sameRankEdges, seq.equalsEdges)
  check(ids.every((u) => lay.positions[u].x === whole.positions[u].x), 'every unit keeps where it stands left to right')
  const xs = order.map((u) => lay.positions[u].x)
  const wholeXs = order.map((u) => whole.positions[u].x)
  check(JSON.stringify([...xs].sort((a, b) => a - b)) === JSON.stringify([...wholeXs].sort((a, b) => a - b)) && order.every((u, i) => lay.positions[u].x === wholeXs[i]),
    'the phased units stand in the columns of the whole matrix, whatever order they were given the phase in')
  const band = lay.lanes[0]
  check(order.every((u) => lay.positions[u].y >= band.y && lay.positions[u].y + lay.height <= band.y + band.h) && ids.filter((u) => !phaseOf.has(u)).every((u) => lay.positions[u].y > band.y + band.h),
    'the phased units in their band, the rest below')
  // Frames from where the units are -- and with them when they are moved.
  const objectModel = { objectOf: new Map([[order[0], 'O'], [order[1], 'O']]), groupOf: new Map([['O', 'G']]), objects: [{ id: 'O', label: 'O' }], groups: [{ id: 'G', label: 'G' }] }
  const boxes = objectBoxes(lay.positions, lay.width, lay.height, objectModel, model)
  const o = boxes.find((b) => b.kind === 'object')
  const inside = (u, b, pos) => pos[u].x >= b.x && pos[u].x + lay.width <= b.x + b.w && pos[u].y >= b.y && pos[u].y + lay.height <= b.y + b.h
  check(o && boxes.some((b) => b.kind === 'group') && order.slice(0, 2).every((u) => inside(u, o, lay.positions)), 'an object framed around its units, a group around its objects')
  const moved = { ...lay.positions, [order[0]]: { x: lay.positions[order[0]].x + 3000, y: lay.positions[order[0]].y } }
  const o2 = objectBoxes(moved, lay.width, lay.height, objectModel, model).find((b) => b.kind === 'object')
  check(inside(order[0], o2, moved) && o2.w > o.w, 'a unit moved aside: its frame follows')
}

// ---- the example data ---------------------------------------------------------------------
{
  const graph = JSON.parse(fs.readFileSync(path.join(ROOT, '0_exampleData/GraphExplorer_Example.json'), 'utf8'))
  const ids = Object.keys(graph.nodes).filter((id) => graph.nodes[id].t.includes('Stratigraphic_Unit'))
  const prop = detectDotOneProperties(graph, ids)[0]
  const r = checkMatrix(ids, (id) => graph.nodes[id].l, buildSequence(graph, ids, prop))
  check(r.counts.error === 0, `the example matrix (${ids.length} units) has no errors`, r.issues.filter((i) => i.severity === 'error').map((i) => i.message).join(' | '))
  console.log(`         findings: ${JSON.stringify(r.counts)}`)
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\n[done]')
process.exit(failures ? 1 : 0)
