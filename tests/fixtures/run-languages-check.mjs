// run-languages-check.mjs
//
// A multilingual graph read in one of its languages (src/views/lib/languages.js,
// the store's displayLang):
//   - labels and type names in the language chosen, the primary where there is
//     no translation; a graph in one language and the primary itself untouched
//   - in the store: switched without losing tab, selection or trail; an update
//     keeps the language; saving keeps the graph's own labels; a new graph
//     without that language falls back to its primary
//
// Usage: node tests/fixtures/run-languages-check.mjs

import { register } from 'node:module'
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context) } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' && !/\\.[cm]?js$/.test(specifier)) return next(specifier + '.js', context)
    throw err
  }
}`))

const L = (f) => new URL('../../src/views/lib/' + f, import.meta.url).href
const { localizeGraph, languagesOf } = await import(L('languages.js'))
const { createExplorerStore } = await import(new URL('../../src/views/store.js', import.meta.url).href)

let failures = 0
const check = (cond, what, detail = '') => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${what}${!cond && detail ? `\n        ${detail}` : ''}`)
  if (!cond) failures++
}

const graph = () => ({
  meta: { title: 'test' },
  languages: { primary: 'de', additional: ['en'] },
  schema: { typeLabels: { Fund: 'Fund', Ort: 'Ort' }, typeLabelsI18n: { en: { Fund: 'Find' } }, typeColors: {}, edgeLabels: {}, mainAttrs: {} },
  nodes: {
    a: { t: 'Fund', l: 'Scherbe', l_i18n: { en: 'Sherd' }, a: { Material: 'Ton' }, o: { liegt: ['b'] }, i: {} },
    b: { t: 'Ort', l: 'Grube 1', a: {}, o: {}, i: { liegt: ['a'] } },
  },
})

console.log('localizeGraph')
{
  const g = graph()
  const en = localizeGraph(g, 'en')
  check(en.nodes.a.l === 'Sherd' && en.nodes.a.l_primary === 'Scherbe' && en.nodes.b === g.nodes.b, 'a translated label in English, the primary kept beside it; an untranslated node the very same object')
  check(en.schema.typeLabels.Fund === 'Find' && en.schema.typeLabels.Ort === 'Ort', 'type names likewise, the primary where there is no translation')
  check(g.nodes.a.l === 'Scherbe', 'the graph itself untouched')
  check(localizeGraph(g, 'de') === g && localizeGraph(g, null) === g, 'the primary: the same graph')
  const mono = { ...graph(), languages: undefined }
  check(languagesOf(mono) === null && localizeGraph(mono, 'en') === mono, 'a graph in one language: nothing to do')
}

console.log('the store')
{
  const store = createExplorerStore({ prefsKey: 'test:languages' })
  const S = () => store.getState()
  S().loadGraph(graph())
  S().navigateTo?.('a', false)
  S().setActiveTab?.('explore')
  const tabBefore = S().activeTab
  S().setDisplayLang('en')
  check(S().graph.nodes.a.l === 'Sherd' && S().schema.typeLabels.Fund === 'Find', 'switched: the views read English')
  check(S().activeTab === tabBefore && S().nodeIds.length === 2, 'tab and nodes as they were')
  const updated = graph()
  updated.nodes.a.a.Material = 'Bronze'
  S().updateGraph(updated)
  check(S().graph.nodes.a.l === 'Sherd' && S().graph.nodes.a.a.Material === 'Bronze', 'an update keeps the language')
  check(S().graphForSaving().nodes.a.l === 'Scherbe', 'saved in the graph’s own labels')
  S().setDisplayLang('fr')
  check(S().displayLang === null && S().graph.nodes.a.l === 'Scherbe', 'a language the graph does not have: its primary')
  S().setDisplayLang('en')
  S().loadGraph({ ...graph(), languages: undefined })
  check(S().displayLang === null && S().graph.nodes.a.l === 'Scherbe', 'a new graph without that language: its primary')
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\n[done]')
process.exit(failures ? 1 : 0)
