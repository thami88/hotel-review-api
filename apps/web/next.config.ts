import type { NextConfig } from "next";

const backendOrigin = process.env.BACKEND_ORIGIN?.replace(/\/+$/, "");

if (!backendOrigin) {
  throw new Error("BACKEND_ORIGIN is required");
}

const nextConfig: NextConfig = {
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

  async rewrites() {
    return [
      {
        source: "/api/auth/:path*",
        destination: `${backendOrigin}/api/auth/:path*`,
      },
      {
        source: "/api/backend/:path*",
        destination: `${backendOrigin}/v1/:path*`,
      },
    ];
  },

  async redirects() {
  return [
    {
      source: "/",
      destination: "/dashboard",
      permanent: false,
    },
  ];
},
};

export default nextConfig;
