import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.js'

// Reuse the application Vite config (Vue 2 plugin, aliases, define) so SFCs
// compile the same way in tests as in the real build. Do not add a second
// Vue plugin here.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      globals: true,
      include: ['tests/**/*.spec.js'],
      setupFiles: ['tests/setup.js']
    }
  })
)
