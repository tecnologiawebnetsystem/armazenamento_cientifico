import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: "standalone",

  turbopack: {
    root: process.cwd(),
  },

  async headers() {
    const responseHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
    ]

    if (process.env.NODE_ENV === "production") {
      responseHeaders.push({
        key: "Strict-Transport-Security",
        value: "max-age=63072000",
      })
    }

    return [{ source: "/:path*", headers: responseHeaders }]
  },

  async rewrites() {
    const backendUrl =
      process.env.NODE_ENV === "development"
        ? "http://localhost:8080"
        : (process.env.BACKEND_INTERNAL_URL ?? "http://localhost:8080")

    return [
      {
        source: "/api/docs",
        destination: `${backendUrl}/docs`,
      },
      {
        source: "/api/redoc",
        destination: `${backendUrl}/redoc`,
      },
      {
        source: "/api/openapi.json",
        destination: `${backendUrl}/openapi.json`,
      },
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ]
  },
}

export default nextConfig
