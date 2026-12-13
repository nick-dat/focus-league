import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// Production builds always talk to api.focusmate.com. Only `vite build --mode test` (output: dist-test/, never
// deployed) may point at a local fake Focusmate for testing.
export default defineConfig(({ mode }) => {
  const test = mode === 'test';
  if (process.env.VITE_FM_BASE && !test) throw new Error('VITE_FM_BASE is only allowed with --mode test');
  const fake = process.env.VITE_FM_BASE ? new URL(process.env.VITE_FM_BASE).origin : '';
  return {
    root: 'web',
    plugins: [
      preact(),
      {
        name: 'test-csp',
        closeBundle() {
          if (!test || !fake) return;
          const p = 'dist-test/_headers';
          writeFileSync(p, readFileSync(p, 'utf8').replace("connect-src 'self' https://api.focusmate.com", `connect-src 'self' https://api.focusmate.com ${fake}`));
        },
      },
    ],
    build: {
      outDir: test ? '../dist-test' : '../dist',
      emptyOutDir: true,
      // Never inline assets as data: URLs, so the Content-Security-Policy can stay strict ('self' only).
      assetsInlineLimit: 0,
      sourcemap: false,
    },
  };
});
