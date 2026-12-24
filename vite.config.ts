import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { defineConfig } from 'vitest/config';

// The normal build only ever contains made-up sample data. Files in private/ are
// read only in "private" mode, which writes one self-contained page to dist-private/.
export default defineConfig(({ mode }) => {
  const isPrivate = mode === 'private';
  const dataset = isPrivate ? './src/data/private.ts' : './src/data/sample.ts';
  return {
    plugins: [react(), ...(isPrivate ? [viteSingleFile()] : [])],
    resolve: { alias: { '@dataset': fileURLToPath(new URL(dataset, import.meta.url)) } },
    build: { outDir: isPrivate ? 'dist-private' : 'dist' },
  };
});
