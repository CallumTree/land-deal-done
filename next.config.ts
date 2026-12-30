import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Our own copies of open maps go out with the pages that read them.
  outputFileTracingIncludes: { "/api/site-checks": ["./data/england/*.json.gz", "./data/wales/*.json.gz"], "/api/titles": ["./data/wales/*.json.gz"] },
  cacheComponents: true,
  partialPrefetching: true,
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
