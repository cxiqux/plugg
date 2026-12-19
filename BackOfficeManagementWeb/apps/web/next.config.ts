import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  // O núcleo compartilhado (@plugga/core) é TypeScript cru no workspace.
  transpilePackages: ["@plugga/core"],
  experimental: {
    // O portal é uma área autenticada renderizada no navegador (token em memória); a validação
    // de navegação instantânea só roda nos segmentos que exportarem `instant`.
    instantInsights: { validationLevel: "manual-warning" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
