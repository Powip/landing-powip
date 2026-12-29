import { CambioTag } from "./CambioTag";
import { ChevronRight, CloudOff, MapPin, MessageCircle, Phone } from "lucide-react";
import { failureReasonLabel, mapsSearchHref, money, PAYMENT_CHIP, whatsappHref } from "./format";
import type { ReactNode } from "react";
import type { RepartidorOrder } from "./types";

interface OrderCardProps {
  order: RepartidorOrder;
  showCollectAmount: boolean;
  /** En la lista: abre el detalle del pedido (acciones del repartidor). */
  onOpen?: () => void;
  /** Entrega validada: el link pide revisión de la tienda (solo empresas con la función activa). */
  reviewMode?: boolean;
  /** Entrega cuya foto todavía no llegó a la tienda. */
  photoSlot?: ReactNode;
}

// Tarjeta del pedido. En la lista lleva «Ver detalle»; las acciones (No pude entregar, y luego confirmar con código)
// viven en el detalle.
export default function OrderCard({ order, showCollectAmount, onOpen, reviewMode = false, photoSlot = null }: OrderCardProps) {
  const chip = PAYMENT_CHIP[order.paymentType];
  const delivered = order.status === "DELIVERED";
  const failed = order.status === "FAILED";
  const charges = showCollectAmount && order.paymentType !== "PREPAID";
  // Entrega validada: «Cobrar» es solo lo que falta. Lo ya cobrado y pendiente de validar va aparte, igual que en la
  // tienda (antes el portal mostraba el saldo completo aunque el voucher ya lo cubría).
  const pendingDriver = reviewMode && charges ? (order.pendingDriverAmount ?? 0) : 0;
  const collect = !charges ? null : reviewMode && order.uncoveredAmount !== null ? order.uncoveredAmount : order.amountToCollect;
  const review = reviewMode ? (order.reviewStatus ?? null) : null;
  const mapsHref = order.mapsUrl ?? (reviewMode ? mapsSearchHref(order.address) : null);

  return (
    <article
      data-testid="rep-order"
      className={`rounded-xl border border-gray-200 bg-white p-4 shadow-sm ${delivered && !photoSlot ? "opacity-60" : ""}`}
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-heading text-base font-bold text-[#1F2937]">{order.orderNumber}</p>
          <CambioTag cambio={order.cambio} />
          {order.itemsSummary && !order.cambio?.entrega && <p className="mt-0.5 text-xs text-[#6B7280]">{order.itemsSummary}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${chip.className}`}>{chip.label}</span>
          {delivered && review === "PENDING" && (
            <span data-testid="rep-review-pending" className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              Entregado, por validar
            </span>
          )}
          {delivered && review === "APPROVED" && (
            <span className="rounded-full bg-green-100 px-2.5 py-1 text-[11px] font-semibold text-green-800">Conforme</span>
          )}
          {delivered && review !== "PENDING" && review !== "APPROVED" && (
            <span className="rounded-full bg-green-100 px-2.5 py-1 text-[11px] font-semibold text-green-800">Entregado</span>
          )}
          {failed && <span className="rounded-full bg-red-100 px-2.5 py-1 text-[11px] font-semibold text-red-700">No entregado</span>}
          {!delivered && order.needsCollection === false && (order.driverPayments ?? []).some((payment) => payment.status === "PENDING") && (
            <span className="rounded-full bg-[#C0DDDE] px-2.5 py-1 text-[11px] font-semibold text-[#027778]">Cobro por validar</span>
          )}
          {order.pendingSync && (
            <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              <CloudOff className="h-3 w-3" /> Por enviar
            </span>
          )}
        </div>
      </div>

      <dl className="grid grid-cols-[88px_1fr] gap-x-2 gap-y-1.5 text-[13px]">
        <dt className="font-medium text-[#6B7280]">Cliente</dt>
        <dd className="font-semibold text-[#1F2937]">{order.customerName}</dd>
        {order.dniMasked && (
          <>
            <dt className="font-medium text-[#6B7280]">DNI</dt>
            <dd className="font-semibold text-[#1F2937]">{order.dniMasked}</dd>
          </>
        )}
        {order.phone && (
          <>
            <dt className="font-medium text-[#6B7280]">Teléfono</dt>
            <dd className="font-semibold text-[#1F2937]">{order.phone}</dd>
          </>
        )}
        <dt className="font-medium text-[#6B7280]">Dirección</dt>
        <dd className="font-semibold text-[#1F2937]">{order.address}</dd>
        {order.district && (
          <>
            <dt className="font-medium text-[#6B7280]">Distrito</dt>
            <dd className="font-semibold text-[#1F2937]">{order.district}</dd>
          </>
        )}
        {order.reference && (
          <>
            <dt className="font-medium text-[#6B7280]">Referencia</dt>
            <dd className="font-semibold text-[#1F2937]">{order.reference}</dd>
          </>
        )}
        {order.alsoReceives && (
          <>
            <dt className="font-medium text-[#6B7280]">También recibe</dt>
            <dd data-testid="rep-also-receives" className="font-semibold text-[#1F2937]">
              {order.alsoReceives.name}
              {order.alsoReceives.dniMasked ? `, DNI ${order.alsoReceives.dniMasked}` : ""}
              {order.alsoReceives.phone && (
                <a href={`tel:${order.alsoReceives.phone.replace(/[^\d+]/g, "")}`} className="block text-[#4C2FB5]">
                  {order.alsoReceives.phone}
                </a>
              )}
            </dd>
          </>
        )}
        {order.note && (
          <>
            <dt className="font-medium text-[#6B7280]">Comentario</dt>
            <dd className="font-semibold text-amber-700">{order.note}</dd>
          </>
        )}
      </dl>

      {failed && (
        <p data-testid="rep-failure" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          {failureReasonLabel(order.failureReason)}
          {order.failureNote ? ` · ${order.failureNote}` : ""}
          {order.failureReason === "STORE_REJECTED" && order.reviewReason ? ` · ${order.reviewReason}` : ""}
        </p>
      )}

      {collect !== null && (!reviewMode || collect > 0.005 || pendingDriver <= 0.005) && (
        <p className="pt-3 font-heading text-lg font-bold text-[#1F2937]">
          {reviewMode && collect <= 0.005 ? "Nada por cobrar" : `Cobrar ${money(collect)}`}
        </p>
      )}
      {pendingDriver > 0.005 && (
        <p data-testid="rep-pending-driver" className="pt-3 text-sm font-semibold text-[#027778]">
          Ya cobraste {money(pendingDriver)} · la tienda lo valida
        </p>
      )}
      {showCollectAmount && order.paymentType === "COD_ADVANCE" && order.advancePaid !== null && (
        <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          Adelanto {money(order.advancePaid)} ya pagado
          {collect !== null ? ` · Cobra el saldo de ${money(collect)} en efectivo` : ""}
        </p>
      )}
      {order.paymentType === "PREPAID" && !delivered && (
        <p className="mt-3 text-xs font-medium text-[#027778]">Pedido ya pagado. No cobres nada al cliente.</p>
      )}

      {!delivered && (order.phone || mapsHref) && (
        <div className="mt-3 flex gap-2">
          {mapsHref && (
            <a
              href={mapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#C0DDDE] px-3 py-2 text-xs font-semibold text-[#156588]"
            >
              <MapPin className="h-4 w-4" /> Ver mapa
            </a>
          )}
          {order.phone && (
            <>
              <a
                href={`tel:${order.phone.replace(/[^\d+]/g, "")}`}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#4C2FB5] bg-white px-3 py-2 text-xs font-semibold text-[#4C2FB5]"
                aria-label={`Llamar a ${order.customerName}`}
              >
                <Phone className="h-4 w-4" />
              </a>
              <a
                href={whatsappHref(order.phone)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#4C2FB5] bg-white px-3 py-2 text-xs font-semibold text-[#4C2FB5]"
                aria-label={`WhatsApp a ${order.customerName}`}
              >
                <MessageCircle className="h-4 w-4" /> WA
              </a>
            </>
          )}
        </div>
      )}

      {photoSlot}

      {onOpen && !delivered && (
        <button
          type="button"
          onClick={onOpen}
          className="mt-3 flex w-full items-center justify-center gap-1 rounded-lg bg-[#4C2FB5] px-4 py-2.5 text-sm font-semibold text-white"
        >
          Ver detalle <ChevronRight className="h-4 w-4" />
        </button>
      )}
    </article>
  );
}
