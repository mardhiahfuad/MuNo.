import { cpSync } from 'node:fs';
import { defineConfig } from 'vite';

// js/ and data/ are loaded as plain files, so copy them into the finished site.
const copyGameFiles = {
  name: 'copy-game-files',
  apply: 'build',
  closeBundle() {
    for (const folder of ['js', 'data']) cpSync(folder, 'dist/' + folder, { recursive: true });
  },
};

export default defineConfig({
  base: './',
  server: { port: 5173 },
  plugins: [copyGameFiles],
});
