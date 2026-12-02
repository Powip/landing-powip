"use client";

import { ArrowLeft, XCircle } from "lucide-react";
import OrderCard from "./OrderCard";
import type { RepartidorOrder } from "./types";

interface OrderDetailProps {
  order: RepartidorOrder;
  showCollectAmount: boolean;
  onBack: () => void;
  onFailed: () => void;
}

// Detalle del pedido (parte 2). «Confirmar entrega» queda oculto hasta la parte 3: sin código no se confirma.
export default function OrderDetail({ order, showCollectAmount, onBack, onFailed }: OrderDetailProps) {
  const closed = order.status === "DELIVERED" || order.cancelled;
  return (
    <div className="min-h-screen bg-[#F3F4F6] font-sans">
      <div className="mx-auto max-w-md pb-8">
        <header className="flex items-center gap-2 bg-[#1F2937] px-4 py-4">
          <button type="button" onClick={onBack} aria-label="Volver a la lista" className="rounded-lg p-2 text-white hover:bg-white/10">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-heading text-lg font-bold text-white">Pedido {order.orderNumber}</h1>
        </header>

        <div className="space-y-3 p-4">
          <OrderCard order={order} showCollectAmount={showCollectAmount} />

          {!closed && (
            <button
              type="button"
              onClick={onFailed}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-3 text-sm font-semibold text-red-700"
            >
              <XCircle className="h-4 w-4" />
              {order.status === "FAILED" ? "Cambiar motivo de no entrega" : "No pude entregar"}
            </button>
          )}
          <p className="text-center text-xs text-[#6B7280]">
            Si no pudiste entregar, el pedido sigue en tu ruta y la tienda decide qué hacer al cierre.
          </p>
        </div>
      </div>
    </div>
  );
}
