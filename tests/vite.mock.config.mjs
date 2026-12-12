// Builds the app against tests/mock-supabase.js for browser tests (never deployed).
import { defineConfig, mergeConfig } from "vite";
import { fileURLToPath, URL } from "node:url";
import base from "../vite.config.js";

export default defineConfig((env) =>
  mergeConfig(base(env), {
    resolve: { alias: { "@supabase/supabase-js": fileURLToPath(new URL("./mock-supabase.js", import.meta.url)) } },
  })
);
