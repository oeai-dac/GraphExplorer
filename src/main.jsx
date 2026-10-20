import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { createExplorerStore, ExplorerStoreProvider } from './views/store'
import { typeLabel, edgeLabel, humaniseKey } from './views/lib/schema'
import { IS_WEB } from './views/lib/webBuild'
import './views/views.css'
import './styles.css'
// Die Browser-Seite der Kopplung an QGIS und Blender. Sie ist in jedem Build
// dabei -- start.bat und Standalone-Datei sind damit ein und derselbe
// Explorer, an den sich die Plugins anhängen. Ohne Verbindung bleibt sie
// still; verbinden lässt sich jederzeit über die Leiste unten links.
import './views/bridge/explorer-bridge.js'

// Version des Vertrags zwischen App und Brücke. Wird erhöht, sobald sich
// ändert, was hier bereitgestellt wird -- die Python-Seite prüft sie beim
// Verbinden und kann dann klar sagen "Plugin und Explorer passen nicht
// zusammen", statt an einer fehlenden Methode aufzulaufen.
//
// 2: describeValues/collectValues -- die Graph-Seite der Werteübernahme in
//    die QGIS-Attributtabelle. Die Wirte prüfen auf "mindestens", nicht auf
//    "genau".
// 3: describeGraph liefert zusätzlich die Anzeigenamen (labels), damit die
//    Wirte Typen, Beziehungen und Attribute so nennen wie der Explorer.
// 4: describeGeometries/writeGeometries/collectGeometries -- Geometrien in
//    beide Richtungen; describeValueWrites/writeValues und
//    describeNewNodes/createNodes -- Werte und neue Datensätze aus QGIS. Der
//    GraphExplorer antwortet aufs Schreiben "nur Anzeige"; schreiben kann der
//    OntoGraphNavigator.
const API_VERSION = 4

// The GraphExplorer's one store. The views reach it through the provider
// below; the bridge through the API object, as before.
const store = createExplorerStore()

window.__GRAPH_EXPLORER_API__ = {
  version: API_VERSION,
  store,
  // Dieselben Funktionen, mit denen die Ansichten Namen zeigen -- die Brücke
  // reicht sie an QGIS und Blender weiter (describeGraph -> labels).
  labels: { type: typeLabel, edge: edgeLabel, attr: humaniseKey },
  // Web-Fassung auf GitHub Pages: Die Brücke zeigt dann nur einen Hinweis auf
  // die lokale Fassung statt des Verbindungsfelds.
  web: IS_WEB,
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ExplorerStoreProvider store={store}>
      <App />
    </ExplorerStoreProvider>
  </React.StrictMode>
)
