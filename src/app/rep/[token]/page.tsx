"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, CloudOff, Link2, Truck, X } from "lucide-react";
import CodeSheet from "@/components/repartidor/CodeSheet";
import CollectSheet from "@/components/repartidor/CollectSheet";
import FailedSheet from "@/components/repartidor/FailedSheet";
import OrderCard from "@/components/repartidor/OrderCard";
import OrderDetail from "@/components/repartidor/OrderDetail";
import { expiryLabel, timeLabel, todayLabel, UNAVAILABLE_REASON } from "@/components/repartidor/format";
import { NOT_FOUND, useRepPortal } from "@/components/repartidor/useRepPortal";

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

// Portal del repartidor (Módulo Repartidor): link público por token, sin login.
// Consulta cada 20 s; si la tienda anula el link o vence, la siguiente consulta trae active:false.
// Parte 2: detalle del pedido, «No pude entregar» y uso sin señal (última lista guardada + cola de acciones).
// Parte 3: confirmar con el código del cliente (solo con señal) o con la liberación de la tienda.
// Parte 4: cobrar en efectivo o con voucher (foto) antes del código; sin señal el cobro queda en cola.
export default function RepartidorPage() {
  const params = useParams();
  const token = typeof params.token === "string" ? params.token : "";
  const portal = useRepPortal(token, process.env.NEXT_PUBLIC_API_VENTAS);
  const { data, loading, error } = portal;
  const [openId, setOpenId] = useState<string | null>(null);
  const [failingId, setFailingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [codingId, setCodingId] = useState<string | null>(null);
  const [collecting, setCollecting] = useState<{ orderId: string; kind: "VOUCHER" | "CASH" } | null>(null);
  const [confirmed, setConfirmed] = useState<{ orderNumber: string; customerName: string } | null>(null);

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
  const failed = data.orders.filter((order) => order.status === "FAILED").length;
  const openOrder = data.orders.find((order) => order.orderId === openId) ?? null;
  const failingOrder = data.orders.find((order) => order.orderId === failingId) ?? null;
  const codingOrder = data.orders.find((order) => order.orderId === codingId) ?? null;
  const collectingOrder = collecting ? (data.orders.find((order) => order.orderId === collecting.orderId) ?? null) : null;

  const banners = (
    <>
      {portal.offline && (
        <div role="status" className="flex items-center gap-2 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-900">
          <CloudOff className="h-4 w-4 shrink-0" />
          <span>
            Sin conexión{portal.savedAt ? ` · datos de las ${timeLabel(portal.savedAt)}` : ""}
            {portal.pending > 0 ? ` · ${portal.pending} por enviar` : ""}
          </span>
        </div>
      )}
      {!portal.offline && portal.pending > 0 && (
        <div role="status" className="bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
          Enviando {portal.pending} {portal.pending === 1 ? "acción guardada" : "acciones guardadas"}…
        </div>
      )}
      {portal.rejected.length > 0 && (
        <div role="alert" className="flex items-start gap-2 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700">
          <span className="flex-1">No se pudo registrar: {portal.rejected.join(" · ")}</span>
          <button type="button" onClick={portal.dismissRejected} aria-label="Cerrar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-start gap-2 bg-[#C0DDDE] px-4 py-2 text-xs font-semibold text-[#027778]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );

  const sheet = failingOrder && (
    <FailedSheet
      order={failingOrder}
      onClose={() => setFailingId(null)}
      onSubmit={(input) => portal.markFailed(failingOrder, input)}
      onDone={(result) => {
        // Vuelve a la lista para seguir con la ruta.
        setFailingId(null);
        setOpenId(null);
        setNotice(
          result.kind === "queued"
            ? `Sin señal: ${failingOrder.orderNumber} quedó guardado y se enviará al volver la conexión.`
            : `${failingOrder.orderNumber} quedó como no entregado.`,
        );
      }}
    />
  );

  const showConfirmed = (order: { orderNumber: string; customerName: string }) => {
    setCodingId(null);
    setConfirmed({ orderNumber: order.orderNumber, customerName: order.customerName });
  };

  const codeSheet = codingOrder && (
    <CodeSheet
      order={codingOrder}
      onClose={() => setCodingId(null)}
      onSubmit={(codigo) => portal.validateCode(codingOrder, codigo)}
      onDelivered={() => showConfirmed(codingOrder)}
    />
  );

  const collectSheet = collecting && collectingOrder && (
    <CollectSheet
      order={collectingOrder}
      kind={collecting.kind}
      onClose={() => setCollecting(null)}
      onSubmit={(input) => portal.collect(collectingOrder, input)}
      onDone={(result) => {
        setCollecting(null);
        const what = collecting.kind === "CASH" ? "Efectivo registrado" : "Voucher enviado";
        setNotice(
          result.kind === "queued"
            ? `Sin señal: el cobro de ${collectingOrder.orderNumber} quedó guardado y se enviará al volver la conexión.`
            : `${what} · por validar. Ya puedes pedir el código al cliente.`,
        );
      }}
    />
  );

  // Parte 3: pantalla de éxito al confirmar una entrega; «Siguiente entrega» vuelve a la lista.
  const confirmedOverlay = confirmed && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F2937]/80 p-6 font-sans"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirmed-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 text-center shadow-lg">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#C0DDDE]">
          <CheckCircle2 className="h-9 w-9 text-[#027778]" />
        </div>
        <h2 id="confirmed-title" className="font-heading text-xl font-bold text-[#1F2937]">
          Entrega confirmada
        </h2>
        <p className="mt-1 text-sm text-[#6B7280]">
          {confirmed.orderNumber} · {confirmed.customerName}
        </p>
        <button
          type="button"
          onClick={() => {
            setConfirmed(null);
            setOpenId(null);
          }}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white"
        >
          Siguiente entrega
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );

  if (openOrder) {
    const toOutcome = (result: { ok: boolean; message?: string }) =>
      result.ok ? ({ ok: true } as const) : ({ ok: false, message: result.message ?? "" } as const);
    return (
      <>
        <div className="sticky top-0 z-40">{banners}</div>
        <OrderDetail
          order={openOrder}
          showCollectAmount={data.config.showCollectAmount}
          allowVoucher={data.config.allowVoucher}
          allowCash={data.config.allowCash}
          onCollect={(kind) => setCollecting({ orderId: openOrder.orderId, kind })}
          onBack={() => setOpenId(null)}
          onFailed={() => setFailingId(openOrder.orderId)}
          onEnterCode={() => setCodingId(openOrder.orderId)}
          onRequestRelease={async () => {
            const result = await portal.requestRelease(openOrder);
            if (result.ok) setNotice(`Avisamos a la tienda. Cuando libere ${openOrder.orderNumber}, podrás entregarlo sin código.`);
            return toOutcome(result);
          }}
          onDeliverReleased={async () => {
            const result = await portal.deliverReleased(openOrder);
            if (result.ok) showConfirmed(openOrder);
            return toOutcome(result);
          }}
        />
        {sheet}
        {codeSheet}
        {collectSheet}
        {confirmedOverlay}
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F3F4F6] font-sans">
      <div className="sticky top-0 z-40">{banners}</div>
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
          {failed > 0 ? ` · ${failed} no ${failed === 1 ? "entregado" : "entregados"}` : ""}
        </h2>

        {total === 0 ? (
          <p className="mx-4 rounded-xl border border-gray-200 bg-white p-6 text-center text-sm text-[#6B7280]">
            Este link no tiene pedidos por ahora.
          </p>
        ) : (
          <div className="space-y-3 px-4">
            {data.orders.map((order) => (
              <OrderCard
                key={order.orderId}
                order={order}
                showCollectAmount={data.config.showCollectAmount}
                onOpen={() => {
                  setNotice(null);
                  setOpenId(order.orderId);
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
