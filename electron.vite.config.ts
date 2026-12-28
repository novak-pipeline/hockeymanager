import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { sealHeads } from './scripts/release/sealHeads'
import { keepRawSkaterOut, sealSkater } from './scripts/release/sealSkater'

/** Opt-in profiling build — see the renderer `build` block below. */
const PROFILE_BUILD = process.env.PROFILE_BUILD === '1'

export default defineConfig(({ command }) => ({
  main: {
    // The bought skater ships sealed (src/main/skaterPack.ts); the key is made here, never in git.
    define: { __SKATER_KEY__: JSON.stringify(command === 'build' ? sealSkater(resolve('src/render3d/assets/owner')) : ''),
      __HEADS_KEY__: JSON.stringify(command === 'build' ? sealHeads(resolve(process.env.FACE_LAB || 'K:/facegen-lab', 'export'), resolve('src/render3d/assets/owner')) : '') },
    // "Prepare for upload" checks a mod's database.json with the game's own loader
    // (src/main/mods.ts → src/data/modSchema.ts), which imports through these aliases.
    resolve: {
      alias: {
        '@domain': resolve('src/domain'),
        '@engine': resolve('src/engine'),
        '@data': resolve('src/data')
      }
    },
    build: {
      rollupOptions: {
        input: { index: resolve('src/main/index.ts') }
      }
    }
  },
  preload: {
    build: {
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        // The renderer runs with the Chromium sandbox ENABLED (webPreferences.sandbox:
        // true). A sandboxed preload is evaluated as a plain CommonJS script and
        // canNOT use ESM `import` (Electron throws "Cannot use import statement outside a
        // module" and the window.hockey bridge silently never loads). Force a CommonJS
        // build with a .cjs extension so it's unambiguously CJS regardless of the
        // package's "type": "module".
        output: { format: 'cjs', entryFileNames: '[name].cjs' }
      }
    }
  },
  renderer: {
    root: 'src/renderer',
    // Blender-built athletes (src/render3d/assets/*.glb) load as inlined data: URLs
    assetsInclude: ['**/*.glb'],
    resolve: {
      alias: {
        '@domain': resolve('src/domain'),
        '@engine': resolve('src/engine'),
        '@data': resolve('src/data'),
        '@calibrate': resolve('src/calibrate'),
        '@render2d': resolve('src/render2d'),
        '@render3d': resolve('src/render3d'),
        '@renderer': resolve('src/renderer')
      }
    },
    build: {
      // PROFILE_BUILD=1 produces a build a CPU profiler can read: names survive
      // (no minification) and React/Pixi land in their OWN chunks, so sampled
      // self-time can be attributed by file even though react-dom ships
      // pre-minified. Ordinary builds are untouched.
      ...(PROFILE_BUILD ? { minify: false as const } : {}),
      rollupOptions: {
        input: { index: resolve('src/renderer/index.html') },
        ...(PROFILE_BUILD
          ? { output: { manualChunks: { react: ['react', 'react-dom'], pixi: ['pixi.js'] } } }
          : {})
      }
    },
    // Workers are module workers (`new Worker(url, { type: 'module' })`). Vite's
    // default worker format is 'iife', which cannot code-split; ES workers are
    // what the runtime already asks for.
    worker: { format: 'es' },
    plugins: [react(), keepRawSkaterOut()]
  }
}))
