import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/** La page « Zapp » du téléphone, servie par RemoteServer depuis `out/phone`. */
export default defineConfig({
  root: 'src/phone',
  base: '/phone-assets/',
  resolve: {
    alias: {
      '@phone': resolve('src/phone'),
      '@shared': resolve('src/shared'),
      '@renderer': resolve('src/renderer/src')
    }
  },
  plugins: [react()],
  build: {
    outDir: resolve('out/phone'),
    emptyOutDir: true,
    // À plat, et rien en ligne : la CSP n'autorise que 'self'.
    assetsDir: '',
    assetsInlineLimit: 0
  }
})
