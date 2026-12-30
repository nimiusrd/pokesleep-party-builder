/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const pagesBase = '/pokesleep-party-builder/'

export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? pagesBase : '/',
  worker: {
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
}))
