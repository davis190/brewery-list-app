import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Local dev against the live site: VITE_API_TARGET=https://brewery.claytondavis.dev npm run dev
// (proxies /api and /data; copy config.json into public/ for admin sign-in).
const target = process.env.VITE_API_TARGET;
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: target ? { "/api": { target, changeOrigin: true }, "/data": { target, changeOrigin: true } } : undefined,
  },
  build: { sourcemap: false, chunkSizeWarningLimit: 1200 },
});
