import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pages: https://wogml3270.github.io/dice-kimochi-rush/
export default defineConfig({
  base: '/dice-kimochi-rush/',
  plugins: [react()],
  build: {
    target: 'es2020',
    outDir: 'dist',
  },
});
