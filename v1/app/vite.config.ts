import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// ORBIT_BASE is set by the GitHub Pages workflow (e.g. "/orbit/"). Locally the app runs at "/".
const base = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.ORBIT_BASE || '/'

// Content Security Policy for the built app (GitHub Pages cannot send headers, so it goes into a <meta> tag).
// Scripts only from the app itself, network only to the app and Google Apps Script (the sync backend and
// the redirect it answers through), no plugins, no forms, no <base> tricks. Inline styles stay allowed:
// React and ECharts set style attributes. Not applied in dev, where Vite needs inline scripts for HMR.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

const securityHeaders: Plugin = {
  name: 'orbit-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
    { tag: 'meta', attrs: { name: 'referrer', content: 'no-referrer' }, injectTo: 'head-prepend' },
  ],
}

export default defineConfig({
  base,
  plugins: [
    securityHeaders,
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
