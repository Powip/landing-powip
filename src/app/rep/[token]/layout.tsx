import type { Metadata } from "next";

// El link del repartidor lleva datos de clientes: nunca debe indexarse ni filtrar la URL por Referer.
export const metadata: Metadata = {
  title: "Portal del repartidor",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

export default function RepartidorLayout({ children }: { children: React.ReactNode }) {
  return children;
}
