import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const isOffline = mode === 'offline';
  return {
    plugins: isOffline
      ? [react(), viteSingleFile({ removeViteModuleLoader: true })]
      : [react()],
    base: './',
    build: {
      outDir: isOffline ? 'dist-offline' : 'dist',
      assetsInlineLimit: isOffline ? 8_000_000 : 4096,
      cssCodeSplit: !isOffline,
    },
  };
});
