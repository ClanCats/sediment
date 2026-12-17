import { defineConfig, mergeConfig } from 'vitest/config'
import app from './vite.config'

// the app's own config (the @ alias, __APP_VERSION__) with a DOM to test hooks in
export default mergeConfig(
  app,
  defineConfig({
    test: {
      environment: 'jsdom',
      css: false,
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
      setupFiles: ['src/test/setup.ts'],
    },
  }),
)
