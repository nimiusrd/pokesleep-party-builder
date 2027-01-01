/// <reference types="vitest/config" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const pagesBase = '/pokesleep-party-builder/'

export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? pagesBase : '/',
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // OCR の遅延読み込みが画面本体を参照すると、画面だけの変更でも旧版の OCR の URL が失効する。
          groups: [{ name: 'runtime', test: /(?:rolldown\/runtime|vite\/preload-helper)\.js$/ }],
        },
      },
    },
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
}))
