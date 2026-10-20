// Datings shown on another node (src/views/lib/temporal.js, "show on").
//
//     node tests/fixtures/run-timeline-paths-check.mjs
//
// A small graph where the year sits two steps away from the unit it dates,
// and the example data: each unit's bar recomputed independently from its finds
// and their productions. The dated nodes themselves ("show on" left at its
// default) give exactly what they gave before.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { register } from 'node:module'

register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next){
  try { return await next(spec, ctx) } catch(e){
    if(spec.startsWith('.') && !/\\.(js|mjs|cjs|json)$/.test(spec)) return next(spec + '.js', ctx)
    throw e
  }
}`), import.meta.url)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const T = await import(pathToFileURL(path.join(ROOT, 'src/views/lib/temporal.js')).href)

let failures = 0
const check = (cond, what, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${what}${!cond && detail ? `\n        ${detail}` : ''}`)
  if (!cond) failures++
}

// ---- a small graph -------------------------------------------------------------------------
{
  const n = (t, l, a = {}, o = {}) => ({ t, l, a, o, i: {} })
  const g = {
    nodes: {
      SU1: n('Unit', 'SU 1', {}, { contains: ['F1', 'F2'] }),
      SU2: n('Unit', 'SU 2', {}, { contains: ['F3'] }),
      SU3: n('Unit', 'SU 3', {}, {}),
      F1: n('Find', 'F1', {}, { produced: ['P1'] }),
      F2: n('Find', 'F2', {}, { produced: ['P2'] }),
      F3: n('Find', 'F3', {}, { produced: ['P3'] }),
      P1: n('Production', 'P1', { year: '120' }),
      P2: n('Production', 'P2', { year: '250 n. Chr.' }),
      P3: n('Production', 'P3', { year: '2. Jh.' }),
    },
  }
  for (const nd of Object.values(g.nodes)) for (const [k, ts] of Object.entries(nd.o)) for (const t of ts) (g.nodes[t].i[k] ||= []).push(Object.keys(g.nodes).find((x) => g.nodes[x] === nd))
  const types = T.temporalShowOnTypes(g).map((t) => t.type)
  check(types.includes('Unit') && types.includes('Find'), 'units and finds can show the dates of the productions', types.join())
  const [opt] = T.getTemporalPathOptions(g, 'Unit')
  check(opt?.kind === 'path' && opt.steps.length === 2 && opt.count === 2, 'units: two steps away, two of three units dated', JSON.stringify(opt && { steps: opt.steps, count: opt.count }))
  const ev = T.buildTimelineEvents(g, opt)
  const su1 = ev.find((e) => e.nodeId === 'SU1')
  check(ev.length === 2 && su1.start === 120 && su1.end === 250 && su1.isSpan && su1.count === 2, 'SU 1: one bar from its earliest to its latest find', JSON.stringify(su1))
  const su2 = ev.find((e) => e.nodeId === 'SU2')
  check(su2.start === 100 && su2.end === 200 && su2.count === 1, 'SU 2: its one find\'s century', JSON.stringify(su2))
}

// ---- the example ---------------------------------------------------------------------------
{
  const g = JSON.parse(fs.readFileSync(path.join(ROOT, '0_exampleData', 'GraphExplorer_Example.json'), 'utf8').toString())
  const before = T.buildTimelineEvents(g, T.getTemporalOptions(g)[0])
  check(before.length > 0 && before.every((e) => e.count === undefined), `the dated nodes themselves: ${before.length} events, as before`)
  const su = T.temporalShowOnTypes(g).find((t) => /Stratigraphic/.test(t.type)).type
  const [opt] = T.getTemporalPathOptions(g, su)
  check(/composed of.*produced by/.test(opt.label), `the default for units: ${opt.label}`)
  // Named as a reader names them: explorer names of the relations, the node types between.
  const S = await import(pathToFileURL(path.join(ROOT, 'src/views/lib/schema.js')).href)
  const schema = S.deriveSchema(g)
  const [named] = T.getTemporalPathOptions(g, su, { edge: (k) => S.edgeLabel(schema, k), type: (t) => S.typeLabel(schema, t) })
  check(/→ Find →/.test(named.label) && /→ Production/.test(named.label) && named.id === opt.id, `with explorer names: ${named.label}`)
  const ev = T.buildTimelineEvents(g, opt)
  // Recomputed by hand: every find of the unit, its production's span.
  let wrong = 0
  for (const e of ev) {
    const unit = g.nodes[e.nodeId]
    const spans = []
    for (const [k, finds] of Object.entries(unit.o)) {
      if (k !== opt.steps[0].key) continue
      for (const f of finds) for (const [k2, prods] of Object.entries(g.nodes[f]?.o || {})) {
        if (k2 !== opt.steps[1].key) continue
        for (const p of prods) {
          const evs = T.buildTimelineEvents({ nodes: { [p]: g.nodes[p] } }, opt.target)
          for (const x of evs) spans.push(x)
        }
      }
    }
    const lo = Math.min(...spans.map((x) => x.start))
    const hi = Math.max(...spans.map((x) => x.end))
    if (lo !== e.start || hi !== e.end || spans.length !== e.count) wrong++
  }
  check(ev.length === opt.count && wrong === 0, `${ev.length} units, each bar the earliest to the latest dating of its finds`)
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\n[done]')
process.exit(failures ? 1 : 0)
