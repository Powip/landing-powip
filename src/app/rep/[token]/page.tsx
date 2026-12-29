"use client";

import { type ReactNode, useState } from "react";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, CloudOff, Flag, Link2, Truck, X } from "lucide-react";
import CloseDaySheet from "@/components/repartidor/CloseDaySheet";
import CodeSheet from "@/components/repartidor/CodeSheet";
import ReleasedSheet from "@/components/repartidor/ReleasedSheet";
import CollectSheet from "@/components/repartidor/CollectSheet";
import DeliveredPhoto, { photoMissing } from "@/components/repartidor/DeliveredPhoto";
import DepositSheet, { DepositSummaryCard } from "@/components/repartidor/DepositSheet";
import FailedSheet from "@/components/repartidor/FailedSheet";
import OrderCard from "@/components/repartidor/OrderCard";
import OrderDetail from "@/components/repartidor/OrderDetail";
import { RecojoPhoto, reviewPhotoMissing } from "@/components/repartidor/RecojoBlock";
import { expiryLabel, money, timeLabel, todayLabel, UNAVAILABLE_REASON } from "@/components/repartidor/format";
import { PhotoFailureContext } from "@/components/repartidor/PhotoPicker";
import type { RepartidorCashDeposit, RepartidorClosing, RepartidorPayTo } from "@/components/repartidor/types";
import { NOT_FOUND, type RepPortalState, useRepPortal } from "@/components/repartidor/useRepPortal";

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

const CLOSED_TITLE: Record<RepartidorClosing["closedBy"], string> = {
  DRIVER: "¡Ruta completada!",
  USER: "La tienda cerró el día",
  SYSTEM: "El link venció",
};
const CLOSED_TEXT: Record<RepartidorClosing["closedBy"], string> = {
  DRIVER: "La tienda recibió el reporte automáticamente. Este link quedó desactivado.",
  USER: "La tienda cerró el día de este link. Si aún tienes pedidos, pídele uno nuevo.",
  SYSTEM: "El día se cerró solo al vencer el link. Si aún tienes pedidos, pide uno nuevo a la tienda.",
};

// Parte 5: pantalla final del link cerrado (mockup: «🏁 ¡Ruta completada!»). Solo cifras, sin datos de clientes.
/** Cómo quedó el efectivo con el día cerrado. Si falta depositar, lo dice la tarjeta del comprobante. */
function renditionText(summary: RepartidorCashDeposit | null): string | null {
  if (!summary || summary.missing > 0.005) return null;
  if (summary.cashExpected <= 0.005) return "No tienes efectivo por rendir. Tu día está cerrado.";
  return summary.approved + 0.005 >= summary.cashExpected
    ? `Depositaste ${money(summary.deposited)}. Finanzas ya lo validó.`
    : `Depositaste ${money(summary.deposited)}. Finanzas lo está validando.`;
}

function Completed({
  closing,
  businessName,
  depositSlot = null,
  cashDeposit = null,
}: {
  closing: RepartidorClosing;
  businessName: string | null;
  /** Entrega validada: efectivo que aún falta rendir con comprobante, aunque el link ya esté cerrado o vencido. */
  depositSlot?: ReactNode;
  cashDeposit?: RepartidorCashDeposit | null;
}) {
  const rendition = renditionText(cashDeposit);
  const rows: Array<[string, string]> = [
    ["No entregados", String(closing.failed)],
    ["Volvieron a la tienda", String(closing.pending)],
  ];
  if (closing.cashDeclared !== null) rows.push(["Efectivo entregado", money(closing.cashDeclared)]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#1F2937] p-6 text-center font-sans">
      <div className="w-full max-w-sm">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white/10">
          <Flag className="h-8 w-8 text-white" />
        </div>
        <h1 className="mb-2 font-heading text-2xl font-bold text-white">{CLOSED_TITLE[closing.closedBy]}</h1>
        <p className="mb-1 text-sm text-white/70">
          {closing.delivered} {closing.delivered === 1 ? "entrega confirmada" : "entregas confirmadas"} hoy
        </p>
        <div className="mx-auto my-5 divide-y divide-white/10 rounded-xl bg-white/5 px-4 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between py-2">
              <span className="text-white/60">{label}</span>
              <span className="font-semibold text-white">{value}</span>
            </div>
          ))}
        </div>
        {rendition && <p data-testid="rep-rendition" className="mx-auto mb-5 max-w-[280px] text-sm font-semibold text-white">{rendition}</p>}
        {depositSlot && <div className="mb-5 text-left">{depositSlot}</div>}
        <p className="mx-auto mb-5 max-w-[280px] text-xs leading-relaxed text-white/50">{CLOSED_TEXT[closing.closedBy]}</p>
        <p className="text-xs font-semibold text-white/50">{businessName ? `${businessName} · Powip` : "Powip"}</p>
      </div>
    </div>
  );
}

// Portal del repartidor (Módulo Repartidor): link público por token, sin login.
// Consulta cada 20 s; si la tienda anula el link o vence, la siguiente consulta trae active:false.
// Parte 2: detalle del pedido, «No pude entregar» y uso sin señal (última lista guardada + cola de acciones).
// Parte 3: confirmar con el código del cliente (solo con señal) o con la liberación de la tienda.
// Parte 4: cobrar en efectivo o con voucher (foto) antes del código; sin señal el cobro queda en cola.
// Parte 5: «Finalizar ruta y cerrar el día» (solo con señal) y la pantalla final con el resumen del cierre.
export default function RepartidorPage() {
  const params = useParams();
  const token = typeof params.token === "string" ? params.token : "";
  const portal = useRepPortal(token, process.env.NEXT_PUBLIC_API_VENTAS);
  return (
    <PhotoFailureContext.Provider value={portal.reportPhotoFailure}>
      <Portal portal={portal} />
    </PhotoFailureContext.Provider>
  );
}

function Portal({ portal }: { portal: RepPortalState }) {
  const { data, loading, error } = portal;
  const [openId, setOpenId] = useState<string | null>(null);
  const [failingId, setFailingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [codingId, setCodingId] = useState<string | null>(null);
  const [releasingId, setReleasingId] = useState<string | null>(null);
  const [collecting, setCollecting] = useState<{ orderId: string; kind: "VOUCHER" | "CASH" } | null>(null);
  const [confirmed, setConfirmed] = useState<{ orderNumber: string; customerName: string } | null>(null);
  const [closingDay, setClosingDay] = useState(false);
  const [depositing, setDepositing] = useState(false);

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

  // Entrega validada (solo links con revisión de la tienda): efectivo a rendir con comprobante y medios de pago del negocio.
  const reviewMode = Boolean(data.reviewMode);
  // Ajuste de la tienda: sin el campo (servidor viejo) se pide el código, como siempre.
  const requireCode = data.config.requireDeliveryCode !== false;
  const requirePhoto = data.config.requirePhoto !== false;
  const payTo: RepartidorPayTo | null = reviewMode ? (data.payTo ?? null) : null;
  const cashDeposit: RepartidorCashDeposit | null = reviewMode ? (data.cashDeposit ?? null) : null;
  const depositSheet = depositing && cashDeposit && (
    <DepositSheet
      summary={cashDeposit}
      payTo={payTo}
      onClose={() => setDepositing(false)}
      onSubmit={portal.deposit}
      onDone={(message) => {
        setDepositing(false);
        setNotice(message || "Comprobante enviado · la tienda lo valida.");
      }}
    />
  );
  // Un link anulado ya no recibe comprobantes; uno cerrado o vencido sí (el efectivo sigue en manos del repartidor).
  const depositCard = (canUpload: boolean) =>
    cashDeposit && <DepositSummaryCard summary={cashDeposit} onUpload={canUpload ? () => setDepositing(true) : null} />;

  if (!data.active && data.closing) {
    return (
      <>
        <Completed closing={data.closing} businessName={data.businessName} depositSlot={depositCard(data.status !== "CANCELLED")}
          cashDeposit={data.status === "CANCELLED" ? null : cashDeposit} />
        {portal.photosPending > 0 && (
          <p role="status" className="fixed inset-x-0 top-0 bg-amber-100 px-4 py-3 text-center text-xs font-semibold text-amber-900">
            {portal.photosPending === 1 ? "Falta subir 1 foto." : `Faltan subir ${portal.photosPending} fotos.`} No cierres esta página.
          </p>
        )}
        {notice && (
          <p role="status" className="fixed inset-x-0 bottom-0 bg-[#C0DDDE] px-4 py-3 text-center text-xs font-semibold text-[#027778]">
            {notice}
          </p>
        )}
        {depositSheet}
      </>
    );
  }
  if (!data.active) return <Unavailable message={data.status === "ACTIVE" ? NOT_FOUND : UNAVAILABLE_REASON[data.status]} />;

  const missingPhotos = data.orders.filter((order) => photoMissing(order) || reviewPhotoMissing(order));
  // FEAT-44: lo que recogió y almacén todavía no confirmó.
  const toReturn = data.orders.filter((order) => order.recojo?.devolver);
  const closeBlock = portal.offline
    ? "Necesitas señal para cerrar el día."
    : portal.pending > 0
      ? "Espera a que se envíen tus acciones guardadas."
      : missingPhotos.length > 0
        ? `Falta subir la foto de ${missingPhotos.map((order) => order.orderNumber).join(", ")}.`
        : toReturn.length > 0
          ? `Devuelve a almacén lo que recogiste en ${toReturn.map((order) => order.orderNumber).join(", ")}.`
          : null;
  const total = data.orders.length;
  const delivered = data.orders.filter((order) => order.status === "DELIVERED").length;
  const failed = data.orders.filter((order) => order.status === "FAILED").length;
  const openOrder = data.orders.find((order) => order.orderId === openId) ?? null;
  const failingOrder = data.orders.find((order) => order.orderId === failingId) ?? null;
  const codingOrder = data.orders.find((order) => order.orderId === codingId) ?? null;
  const releasingOrder = data.orders.find((order) => order.orderId === releasingId) ?? null;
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
      withLocation={reviewMode}
      requirePhoto={requirePhoto}
      onClose={() => setCodingId(null)}
      onSubmit={(codigo, proof) => portal.validateCode(codingOrder, codigo, proof)}
      onDelivered={() => showConfirmed(codingOrder)}
    />
  );

  const releasedSheet = releasingOrder && (
    <ReleasedSheet
      order={releasingOrder}
      withLocation={reviewMode}
      onClose={() => setReleasingId(null)}
      noCodeRequired={!requireCode}
      requirePhoto={requirePhoto}
      onSubmit={(proof) => (requireCode ? portal.deliverReleased(releasingOrder, proof) : portal.deliverNoCode(releasingOrder, proof))}
      onDelivered={() => {
        setReleasingId(null);
        showConfirmed(releasingOrder);
      }}
    />
  );

  const collectSheet = collecting && collectingOrder && (
    <CollectSheet
      order={collectingOrder}
      kind={collecting.kind}
      payTo={payTo}
      withLocation={reviewMode}
      onClose={() => setCollecting(null)}
      onSubmit={(input) => portal.collect(collectingOrder, input)}
      onDone={(result) => {
        setCollecting(null);
        const what = collecting.kind === "CASH" ? "Efectivo registrado" : "Voucher enviado";
        setNotice(
          result.kind === "queued"
            ? `Sin señal: el cobro de ${collectingOrder.orderNumber} quedó guardado y se enviará al volver la conexión.`
            : `${what} · por validar. ${requireCode ? "Ya puedes pedir el código al cliente." : "Ya puedes confirmar la entrega."}`,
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
          onRequestShort={async () => {
            const result = await portal.requestShort(openOrder);
            if (result.ok && result.data.state === "REQUESTED") {
              setNotice(`Avisamos a la tienda. Cuando autorice ${openOrder.orderNumber}, podrás entregarlo.`);
            }
            return toOutcome(result);
          }}
          onDeliverReleased={() => setReleasingId(openOrder.orderId)}
          requireCode={requireCode}
          onDeliverNoCode={() => setReleasingId(openOrder.orderId)}
          reviewMode={reviewMode}
          payTo={payTo}
          onReview={async (resultado, photo) => {
            const result = await portal.review(openOrder, resultado, photo);
            if (result.kind === "queued") setNotice(`Sin señal: la revisión de ${openOrder.orderNumber} quedó guardada y se enviará al volver la conexión.`);
            else if (result.kind === "sent" && resultado !== "bien") setNotice(`Avisamos a la tienda: no se hizo el cambio de ${openOrder.orderNumber}.`);
            return result;
          }}
          onAddReviewPhoto={(photo) => portal.addReviewPhoto(openOrder, photo)}
          onRetryPhotos={portal.retryPhotos}
          onMissing={async (items) => toOutcome(await portal.reportMissing(openOrder, items))}
        />
        {sheet}
        {codeSheet}
        {releasedSheet}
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
                reviewMode={reviewMode}
                photoSlot={
                  photoMissing(order) || (order.status === "DELIVERED" && reviewPhotoMissing(order)) ? (
                    <>
                      <DeliveredPhoto
                        order={order}
                        withLocation={reviewMode}
                        onRetry={portal.retryPhotos}
                        onAdd={(photo) => portal.addPhoto(order, photo)}
                      />
                      <RecojoPhoto
                        order={order}
                        withLocation={reviewMode}
                        onRetry={portal.retryPhotos}
                        onAdd={(photo) => portal.addReviewPhoto(order, photo)}
                      />
                    </>
                  ) : null
                }
                onOpen={() => {
                  setNotice(null);
                  setOpenId(order.orderId);
                }}
              />
            ))}
          </div>
        )}

        {toReturn.length > 0 && (
          <section data-testid="rep-devolver" className="mx-4 mt-4 rounded-xl border border-[#b4520c]/30 bg-white p-4">
            <p className="font-heading text-base font-bold text-[#1F2937]">Devolver a almacén</p>
            <ul className="mt-2 space-y-2">
              {toReturn.map((order) => (
                <li key={order.orderId} className="text-sm text-[#1F2937]">
                  <span className="font-semibold">{(order.cambio?.recoge ?? []).join(", ") || "Lo que recogiste"}</span>
                  <span className="block text-xs text-[#6B7280]">{order.orderNumber}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-[#6B7280]">Está a tu cargo hasta que almacén confirme que lo recibió.</p>
          </section>
        )}

        {cashDeposit && <div className="px-4 pt-4">{depositCard(true)}</div>}

        {/* Como el mockup: aparece cuando ya hubo una entrega o un intento; cerrar exige señal y la cola vacía. */}
        {delivered + failed > 0 && (
          <div className="px-4 pt-6">
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setClosingDay(true);
              }}
              disabled={closeBlock !== null}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1F2937] px-4 py-4 text-sm font-bold text-white disabled:opacity-40"
            >
              <Flag className="h-4 w-4" />
              Finalizar ruta y cerrar el día
            </button>
            {closeBlock && <p className="mt-2 text-center text-xs text-[#6B7280]">{closeBlock}</p>}
          </div>
        )}
      </div>
      {closingDay && (
        <CloseDaySheet
          link={data}
          onClose={() => setClosingDay(false)}
          onSubmit={portal.closeDay}
          onDeposit={
            cashDeposit
              ? () => {
                  setClosingDay(false);
                  setDepositing(true);
                }
              : undefined
          }
        />
      )}
      {depositSheet}
    </div>
  );
}
