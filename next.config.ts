import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El portal del repartidor (/rep/<token>) lleva datos de clientes: sin indexar, sin caché y sin Referer.
  async headers() {
    return [
      {
        source: "/rep/:token*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
