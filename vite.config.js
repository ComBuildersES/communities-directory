import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync } from 'fs'
import { resolve } from 'path'
// https://vite.dev/config/

function injectSwBuildVersion() {
  return {
    name: 'inject-sw-build-version',
    closeBundle() {
      const swPath = resolve('./dist/sw.js')
      const sw = readFileSync(swPath, 'utf8')
      writeFileSync(swPath, sw.replace('__BUILD_VERSION__', Date.now()))
    },
  }
}

export default ({ mode }) => {
  // 1. Carga las variables de entorno que empiecen por VITE_
  const env = loadEnv(mode, process.cwd(), 'VITE_')

  return defineConfig({
    plugins: [react(), injectSwBuildVersion()],
    root: './',
    build: {
        outDir: 'dist'
    },
    publicDir: 'public',
    server: {
      host: '0.0.0.0',
      port: 5173,
      strictPort: env.VITE_STRICT_PORT === 'true',
    },
    base: env.VITE_BASE, // build at gh-pages
    resolve: {
      dedupe: ['react', 'react-dom'],
    },
    // Todo lo de ArcGIS (y el QR) se optimiza al arrancar. Lo importan módulos que se cargan
    // tarde (el mapa del panel, la imagen del mapa): si Vite los descubre a mitad de sesión,
    // reoptimiza, cambia el hash de las dependencias y la pestaña abierta pide los ficheros
    // viejos (504): el mapa no carga y una vista lazy cae en "Algo ha fallado".
    // tests/viteOptimizeDeps.test.js exige que cada import de @arcgis del código esté aquí.
    optimizeDeps: {
      include: [
        '@arcgis/core/Graphic',
        '@arcgis/core/Map',
        '@arcgis/core/core/reactiveUtils',
        '@arcgis/core/geometry/Point',
        '@arcgis/core/layers/FeatureLayer',
        '@arcgis/core/renderers/SimpleRenderer',
        '@arcgis/core/smartMapping/labels/clusters.js',
        '@arcgis/core/smartMapping/renderers/pieChart.js',
        '@arcgis/core/symbols/SimpleFillSymbol',
        '@arcgis/map-components/components/arcgis-legend',
        '@arcgis/map-components/components/arcgis-map',
        '@arcgis/map-components/components/arcgis-search',
        'qrcode-generator',
      ],
    },
  })
}
