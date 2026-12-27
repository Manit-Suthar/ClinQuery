import { defineConfig } from "vite";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        // Client-only Vite builds can ignore the React server boundary of these UI libraries.
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" &&
          (warning.id?.includes("/framer-motion/") ||
            warning.id?.includes("/lucide-react/")) &&
          warning.message.includes("use client")
        )
          return;
        warn(warning);
      },
    },
  },
});
