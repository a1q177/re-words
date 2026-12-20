import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: './',
  // The single-file edition embeds the decoder too. The website loads it on first scan.
  build: mode === 'standalone' ? {
    outDir: 'dist-single',
    rolldownOptions: { output: { codeSplitting: false } },
  } : {},
}))
