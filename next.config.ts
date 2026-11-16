import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // forbidden() in lib/session.ts renders app/forbidden.tsx with a 403.
  experimental: { authInterrupts: true },
  // app/embed/dummy/route.ts reads this file at runtime; make sure it ships with the function.
  outputFileTracingIncludes: { "/embed/dummy": ["./legacy/common-metrics-v03.html"] },
};

export default nextConfig;
