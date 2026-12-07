import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// base '/' = served from the site root (Vercel, localhost). Rhea's ERP uses '/aura-erp/' because it lives on GitHub Pages.
export default defineConfig({
  plugins: [react()],
  base: '/',
  resolve: { alias: { '@': path.resolve(__dirname, './src') } }, // used by src/lib/api.js imports in the Procurement module
})
