import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// One self-contained HTML file: easy to host anywhere and to open on a phone.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  build: { target: ['es2022', 'safari16'] },
})
