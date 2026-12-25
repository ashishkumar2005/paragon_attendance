import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// base "./" lets the same build run on GitHub Pages, Vercel, Netlify or Cloudflare Pages.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  build: { chunkSizeWarningLimit: 2000 },
});
