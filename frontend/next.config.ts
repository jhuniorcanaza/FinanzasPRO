import type { NextConfig } from "next";

const isDockerBuild = process.env.DOCKER_BUILD === "1";

const nextConfig: NextConfig = {
  compress: true,
  productionBrowserSourceMaps: false,
  experimental: {
    // Evita compilar miles de íconos/módulos sin usar en lucide-react y recharts
    optimizePackageImports: ["lucide-react", "recharts"],
    ...(isDockerBuild
      ? {
          // Evita saturar RAM/swap en VPS compartidas durante el build
          webpackBuildWorker: false,
          cpus: 1,
        }
      : {}),
  },
  ...(isDockerBuild
    ? {
        output: "standalone",
        eslint: { ignoreDuringBuilds: true },
        typescript: { ignoreBuildErrors: true },
      }
    : {}),
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
};

export default nextConfig;
