
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,

  serverExternalPackages: [
    "pdf-parse",
    "pdfjs-dist",
  ],

  outputFileTracingExcludes: {
    "/*": [
      "**/.venv/**",
      "**/api_python/.venv/**",
      "**/__pycache__/**",
    ],
  },

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "drive.google.com",
      },
    ],
  },

  experimental: {
    proxyTimeout: 300000,
  },

  async rewrites() {
    if (process.env.NODE_ENV !== "development") {
      return [];
    }

    return [
      {
        source: "/api/media",
        destination: "http://127.0.0.1:8000/api/media",
      },
    ];
  },
};

export default nextConfig;
