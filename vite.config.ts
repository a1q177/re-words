import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  base: './',
  // The single-file edition embeds the decoder too. The website loads it on first scan.
  build: {
    // Retain the Vite 8 baseline for other engines while allowing older Android browsers.
    target: ['chrome90', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
    ...(mode === 'standalone' && {
      outDir: 'dist-single',
      rolldownOptions: { output: { codeSplitting: false } },
    }),
  },
}))
