import { defineConfig } from 'vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import { nitro } from 'nitro/vite';
import viteReact from '@vitejs/plugin-react';
// keep your other existing imports (e.g. tailwindcss, viteTsConfigPaths)

export default defineConfig({
  plugins: [
    // keep any existing plugins you already have here
    tanstackStart(),
    nitro(),
    viteReact(),
  ],
});