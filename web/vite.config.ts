import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
const page = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// Relative base: works at any GitHub Pages path without knowing the repo name.
export default defineConfig({ base: "./", plugins: [react(), tailwindcss()], build: { outDir: "../dist", emptyOutDir: true, rollupOptions: { input: { main: page("index.html"), dashboard: page("dashboard/index.html"), report: page("report/index.html") } } } });
