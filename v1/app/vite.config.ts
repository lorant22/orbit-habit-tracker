import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// ORBIT_BASE is set by the GitHub Pages workflow (e.g. "/orbit/"). Locally the app runs at "/".
const base = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.ORBIT_BASE || '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Orbit',
        short_name: 'Orbit',
        description: 'Habits, time, records and sleep in one orbit.',
        theme_color: '#0b0d12',
        background_color: '#0b0d12',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  // The lazy Stats chunk is mostly ECharts (~680 kB, ~230 kB gzipped) and is precached by the service worker.
  build: { chunkSizeWarningLimit: 750 },
  server: { host: true, port: 5173 },
})
