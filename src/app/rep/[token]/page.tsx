"use client";

import { useParams } from "next/navigation";
import { AlertCircle, Link2, Truck } from "lucide-react";
import OrderCard from "@/components/repartidor/OrderCard";
import { expiryLabel, todayLabel, UNAVAILABLE_REASON } from "@/components/repartidor/format";
import type { RepartidorLink } from "@/components/repartidor/types";
import { usePollingResource } from "@/lib/usePollingResource";

const NOT_FOUND = "Este link no existe o ya no está disponible.";

function Unavailable({ message }: { message: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F3F4F6] p-4 font-sans">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100">
          <AlertCircle className="h-7 w-7 text-red-600" />
        </div>
        <h1 className="mb-2 font-heading text-xl font-bold text-[#1F2937]">Link no disponible</h1>
        <p className="text-sm text-[#6B7280]">{message}</p>
      </div>
    </div>
  );
}

// Portal del repartidor (Módulo Repartidor, parte 1): link público por token, sin login y de solo lectura.
// Consulta cada 20 s; si la tienda anula el link o vence, la siguiente consulta trae active:false.
export default function RepartidorPage() {
  const params = useParams();
  const token = typeof params.token === "string" ? params.token : "";

  const { data, loading, error } = usePollingResource<RepartidorLink>({
    url: token ? `${process.env.NEXT_PUBLIC_API_VENTAS}/rep/${encodeURIComponent(token)}` : null,
    intervalMs: 20000,
    cache: "no-store",
    notFoundMessage: NOT_FOUND,
    genericErrorMessage: "No pudimos cargar tus pedidos. Revisa tu conexión y vuelve a abrir el link.",
    shouldStopPolling: (link) => !link.active,
  });

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F4F6] font-sans">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-[#4C2FB5] border-t-transparent" />
          <p className="text-sm text-[#6B7280]">Cargando tus pedidos…</p>
        </div>
      </div>
    );
  }

  if (error || !data) return <Unavailable message={error || NOT_FOUND} />;
  if (!data.active) return <Unavailable message={data.status === "ACTIVE" ? NOT_FOUND : UNAVAILABLE_REASON[data.status]} />;

  const total = data.orders.length;
  const delivered = data.orders.filter((order) => order.status === "DELIVERED").length;

  return (
    <div className="min-h-screen bg-[#F3F4F6] font-sans">
      <div className="mx-auto max-w-md pb-8">
        <header className="bg-[#1F2937] px-5 pb-5 pt-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/10">
            <Truck className="h-6 w-6 text-white" />
          </div>
          <h1 className="font-heading text-xl font-bold text-white">Portal del repartidor</h1>
          <p className="mt-1 text-xs text-white/60">
            {data.businessName ? `${data.businessName} · ` : ""}
            {todayLabel()}
          </p>
        </header>

        <section className="mx-4 mt-4 rounded-xl border border-gray-200 bg-white p-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Tu link (temporal)</p>
          <div className="mb-2 flex items-center gap-2 rounded-lg bg-[#F3F4F6] px-3 py-2">
            <Link2 className="h-4 w-4 shrink-0 text-[#027778]" />
            <span className="truncate text-sm font-semibold text-[#1F2937]">
              {data.label} · {data.driverName}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-[#6B7280]">
            {data.courierName} · {expiryLabel(data.expiresAt)}. Al vencer, el link se desactiva solo. No lo compartas.
          </p>
        </section>

        <h2 className="px-4 pb-2 pt-4 text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
          Pedidos del día — {delivered} de {total} entregados
        </h2>

        {total === 0 ? (
          <p className="mx-4 rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-[#6B7280]">
            Este link no tiene pedidos por ahora.
          </p>
        ) : (
          <div className="space-y-3 px-4">
            {data.orders.map((order) => (
              <OrderCard key={order.orderId} order={order} showCollectAmount={data.config.showCollectAmount} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
