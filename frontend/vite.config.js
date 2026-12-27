import { defineConfig } from "vite";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        // Client-only Vite builds can ignore Framer Motion's React server boundary.
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" &&
          warning.id?.includes("/framer-motion/") &&
          warning.message.includes("use client")
        )
          return;
        warn(warning);
      },
    },
  },
});
