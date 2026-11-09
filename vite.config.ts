import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: { watch: { ignored: ['**/library/**', '**/catalog/logic-patches.json'] } },
});
