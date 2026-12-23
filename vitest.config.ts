import { realpathSync } from "node:fs";
import { defineConfig } from "vitest/config";
// realpath fixes the drive-letter case on Windows, which otherwise loads vitest twice.
export default defineConfig({ root: realpathSync.native("."), test: { include: ["tests/**/*.test.ts"] } });
