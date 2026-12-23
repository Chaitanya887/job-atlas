import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
// Relative base: works at any GitHub Pages path without knowing the repo name.
export default defineConfig({ base: "./", plugins: [react(), tailwindcss()], build: { outDir: "../dist", emptyOutDir: true } });
