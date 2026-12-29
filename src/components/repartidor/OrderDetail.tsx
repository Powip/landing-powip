"use client";

import { type ReactNode, useState } from "react";
import { ArrowLeft, Banknote, CheckCircle2, Clock, CloudOff, KeyRound, Loader2, Lock, ShieldCheck, Smartphone, XCircle } from "lucide-react";
import { money } from "./format";
import FaltanteBlock from "./FaltanteBlock";
import OrderCard from "./OrderCard";
import PayToBlock from "./PayToBlock";
import RecojoBlock, { needsReview } from "./RecojoBlock";
import type { RepartidorCollectKind, RepartidorDriverPayment, RepartidorOrder, RepartidorPayTo, RepartidorRevision } from "./types";
import type { ActionResult } from "./useRepPortal";

type Outcome = { ok: true } | { ok: false; message: string };

interface OrderDetailProps {
  order: RepartidorOrder;
  showCollectAmount: boolean;
  /** Lo que la tienda activó en el link (parte 4). */
  allowVoucher: boolean;
  allowCash: boolean;
  /** Abre la hoja de cobro: efectivo o voucher. */
  onCollect: (kind: RepartidorCollectKind) => void;
  onBack: () => void;
  onFailed: () => void;
  /** Abre la hoja para escribir el código del cliente. */
  onEnterCode: () => void;
  /** El cliente no tiene su código: pedir a la tienda que libere la entrega. */
  onRequestRelease: () => Promise<Outcome>;
  /** Cobró menos que el saldo: pedir a la tienda que autorice la entrega. */
  onRequestShort?: () => Promise<Outcome>;
  /** La tienda ya liberó: abre la hoja de foto para entregar sin código. */
  onDeliverReleased: () => void;
  /** false = la tienda no pide el código del cliente (ajuste por empresa). Por defecto se pide, como siempre. */
  requireCode?: boolean;
  /** Sin código: abre la hoja de foto para confirmar la entrega. */
  onDeliverNoCode?: () => void;
  /** Entrega validada: la tienda revisa cada entrega; medios de pago del negocio para cobrar. */
  reviewMode?: boolean;
  payTo?: RepartidorPayTo | null;
  /** FEAT-44: revisión de lo que entrega el cliente, su foto y «Falta un producto». */
  onReview?: (resultado: RepartidorRevision, photo: Blob | null) => Promise<ActionResult>;
  onAddReviewPhoto?: (photo: Blob) => Promise<void>;
  onRetryPhotos?: () => void;
  onMissing?: (items: Array<{ itemId: string; cantidad: number }>) => Promise<Outcome>;
}

const MAX_ATTEMPTS = 5;

/** Estado de un cobro del repartidor, como lo ve él en el detalle. */
export function driverPaymentLabel(payment: RepartidorDriverPayment): { text: string; className: string } {
  const what = payment.kind === "CASH" ? "Efectivo" : "Voucher";
  const amount = payment.amount !== null ? ` ${money(payment.amount)}` : "";
  switch (payment.status) {
    case "QUEUED":
      return { text: `${what}${amount} · por enviar`, className: "bg-amber-100 text-amber-800" };
    case "PAID":
      return { text: `${what}${amount} · validado`, className: "bg-green-100 text-green-800" };
    case "REJECTED":
      return { text: `${what}${amount} · rechazado`, className: "bg-red-100 text-red-700" };
    default:
      return {
        text: payment.kind === "CASH" ? `Efectivo${amount} · por validar` : `Voucher enviado${amount} · por validar`,
        className: "bg-[#C0DDDE] text-[#027778]",
      };
  }
}

function Box({ tone, icon, title, children }: { tone: "info" | "warn" | "error" | "ok"; icon: ReactNode; title: string; children?: ReactNode }) {
  const tones = {
    info: "border-[#C0DDDE] bg-[#C0DDDE]/40 text-[#027778]",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-red-200 bg-red-50 text-red-800",
    ok: "border-green-200 bg-green-50 text-green-800",
  } as const;
  return (
    <div className={`rounded-lg border px-4 py-3 ${tones[tone]}`} role="status">
      <p className="flex items-center gap-2 text-sm font-semibold">
        {icon}
        {title}
      </p>
      {children && <div className="mt-1 text-xs leading-relaxed">{children}</div>}
    </div>
  );
}

// Detalle del pedido. Parte 2: «No pude entregar». Parte 3: confirmar la entrega con el código del cliente o, si
// no lo tiene, pedir a la tienda que libere la entrega. Sin código válido o liberación no se confirma.
export default function OrderDetail({
  order,
  showCollectAmount,
  allowVoucher,
  allowCash,
  onCollect,
  onBack,
  onFailed,
  onEnterCode,
  onRequestRelease,
  onRequestShort,
  onDeliverReleased,
  requireCode = true,
  onDeliverNoCode = () => undefined,
  reviewMode = false,
  payTo = null,
  onReview,
  onAddReviewPhoto = async () => undefined,
  onRetryPhotos = () => undefined,
  onMissing,
}: OrderDetailProps) {
  const [busy, setBusy] = useState<"release" | "short" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closed = order.status === "DELIVERED" || order.cancelled;
  const { state, releaseStatus, attemptsLeft } = order.code;
  const noCodeMode = !requireCode;
  const released = releaseStatus === "APPROVED" && state === "ready";
  const canAskRelease = !noCodeMode && !closed && (state === "ready" || state === "locked") && releaseStatus !== "REQUESTED" && !released;
  const viaText =
    order.deliveredVia === "OWNER_RELEASE"
      ? "Liberada por la tienda, sin código."
      : order.deliveredVia === "NO_CODE"
        ? "Entregada sin código: la tienda no lo pide."
        : "Confirmada con el código del cliente.";
  // Parte 4: con saldo sin cubrir el servidor no acepta el código; primero se registra el cobro.
  // Si la tienda autorizó entregar con lo cobrado, ya no frena.
  const shortApproved = order.shortCollection === "APPROVED";
  const mustCollect = !order.cancelled && order.needsCollection && !shortApproved;
  // FEAT-44: con algo que recoger, primero se revisa; sin aprobarlo no se cobra ni se entrega.
  const mustReview = !closed && needsReview(order);
  const reviewQueued = !closed && Boolean(order.recojo?.porEnviar);
  const blocked = mustCollect || mustReview || reviewQueued;
  const payments = order.driverPayments ?? [];
  // El servidor solo acepta el pedido de autorización con un cobro ya registrado (no uno guardado sin señal).
  const partial = !closed && mustCollect && payments.some((payment) => payment.status === "PENDING");
  const missingText = order.uncoveredAmount !== null ? `Falta ${money(order.uncoveredAmount)}.` : "Falta cobrar una parte.";
  const blockedText = mustReview
    ? order.recojo?.resultado
      ? "No se hizo el cambio: la tienda decide qué sigue."
      : "Primero revisa lo que te entrega el cliente."
    : reviewQueued
      ? "Espera a que se envíe la revisión."
      : partial ? "Cobra lo que falta o espera la autorización de la tienda." : "Primero registra el cobro.";
  const rejectedPayment = payments.some((payment) => payment.status === "REJECTED");

  const run = async (kind: "release" | "short", action: () => Promise<Outcome>) => {
    setBusy(kind);
    setError(null);
    const result = await action();
    setBusy(null);
    if (!result.ok) setError(result.message);
  };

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
          <OrderCard order={order} showCollectAmount={showCollectAmount} reviewMode={reviewMode} />

          {!order.cancelled && onReview && (
            <RecojoBlock order={order} onReview={onReview} onAddPhoto={onAddReviewPhoto} onRetryPhotos={onRetryPhotos} withLocation={reviewMode} />
          )}
          {!order.cancelled && onMissing && <FaltanteBlock order={order} onSubmit={onMissing} />}

          {mustCollect && !mustReview && (
            <section data-testid="rep-collect" className="rounded-xl border border-[#4C2FB5]/30 bg-white p-4">
              <p className="font-heading text-lg font-bold text-[#1F2937]">
                {order.uncoveredAmount !== null ? `Cobrar ${money(order.uncoveredAmount)}` : "Cobra al cliente"}
              </p>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                {rejectedPayment ? "La tienda rechazó un cobro anterior. Vuelve a cobrar el saldo." : "Registra el cobro antes de confirmar la entrega."}
              </p>
              <div className="mt-3 space-y-2">
                {allowCash && (
                  <button
                    type="button"
                    onClick={() => onCollect("CASH")}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white"
                  >
                    <Banknote className="h-4 w-4" />
                    Me pagó en efectivo
                  </button>
                )}
                {allowVoucher && (
                  <button
                    type="button"
                    onClick={() => onCollect("VOUCHER")}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#4C2FB5] bg-white px-4 py-3 text-sm font-semibold text-[#4C2FB5]"
                  >
                    <Smartphone className="h-4 w-4" />
                    Me pagó con Yape/Plin (subir foto)
                  </button>
                )}
                {!allowCash && !allowVoucher && (
                  <p className="text-xs font-semibold text-amber-800">La tienda no activó el cobro en este link. Pídele que libere la entrega.</p>
                )}
              </div>
              {reviewMode && allowCash && (
                <p className="mt-2 text-xs text-[#6B7280]">
                  Si te paga en efectivo, luego Yapea o deposita ese dinero a la tienda y sube la foto del comprobante. Sin ese
                  comprobante no puedes cerrar el día.
                </p>
              )}
              {reviewMode && payTo && (
                <div className="mt-3">
                  <PayToBlock payTo={payTo} title="Medios de pago de la tienda" />
                </div>
              )}
            </section>
          )}

          {partial && order.shortCollection === "REQUESTED" && (
            <Box tone="warn" icon={<Clock className="h-4 w-4" />} title="Esperando la autorización de la tienda">
              {missingText} Cuando la tienda autorice, podrás confirmar la entrega.
            </Box>
          )}
          {partial && order.shortCollection !== "REQUESTED" && onRequestShort && (
            <div data-testid="rep-short" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
              <p className="text-sm font-semibold">{missingText} La tienda debe autorizar la entrega.</p>
              <button
                type="button"
                onClick={() => void run("short", onRequestShort)}
                disabled={busy !== null || order.pendingSync}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-[#4C2FB5] bg-white px-4 py-3 text-sm font-semibold text-[#4C2FB5] disabled:opacity-40"
              >
                {busy === "short" && <Loader2 className="h-4 w-4 animate-spin" />}
                Pedir autorización
              </button>
            </div>
          )}
          {!closed && order.needsCollection && shortApproved && (
            <Box tone="ok" icon={<ShieldCheck className="h-4 w-4" />} title="La tienda autorizó la entrega">
              {missingText} Puedes entregar con lo que ya cobraste.
            </Box>
          )}

          {payments.length > 0 && (
            <ul data-testid="rep-payments" className="flex flex-wrap gap-2">
              {payments.map((payment, index) => {
                const label = driverPaymentLabel(payment);
                return (
                  // Lista corta, en el orden en que se registró: el índice basta como clave.
                  <li key={index} className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${label.className}`}>
                    {payment.status === "QUEUED" && <CloudOff className="h-3 w-3" />}
                    {label.text}
                  </li>
                );
              })}
            </ul>
          )}

          {order.status === "DELIVERED" && reviewMode && order.reviewStatus === "PENDING" && (
            <Box tone="warn" icon={<Clock className="h-4 w-4" />} title="Entregado, por validar">
              {viaText} La
              tienda revisa la foto y los datos de la entrega antes de darla por cerrada.
            </Box>
          )}
          {order.status === "DELIVERED" && !(reviewMode && order.reviewStatus === "PENDING") && (
            <Box tone="ok" icon={<CheckCircle2 className="h-4 w-4" />} title={reviewMode && order.reviewStatus === "APPROVED" ? "Entrega conforme" : "Entrega registrada"}>
              {viaText}
              {reviewMode && order.reviewStatus === "APPROVED" ? " La tienda la revisó y la dio por buena." : ""}
            </Box>
          )}
          {order.status === "FAILED" && order.failureReason === "STORE_REJECTED" && (
            <Box tone="error" icon={<XCircle className="h-4 w-4" />} title="La tienda marcó la entrega como no conforme">
              {order.reviewReason ? `Motivo: ${order.reviewReason}. ` : ""}El pedido vuelve a tu ruta. Habla con la tienda antes de volver a
              entregarlo.
            </Box>
          )}

          {!closed && noCodeMode && (
            <>
              <button
                type="button"
                onClick={onDeliverNoCode}
                disabled={busy !== null || blocked}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirmar entrega
              </button>
              {blocked && <p className="text-center text-xs text-[#6B7280]">{blockedText}</p>}
            </>
          )}

          {!closed && !noCodeMode && released && (
            <>
              <Box tone="info" icon={<ShieldCheck className="h-4 w-4" />} title="La tienda liberó esta entrega">
                Puedes entregar sin el código del cliente.
              </Box>
              <button
                type="button"
                onClick={onDeliverReleased}
                disabled={busy !== null || blocked}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                <CheckCircle2 className="h-4 w-4" />
                Entregar (liberado por la tienda)
              </button>
              {blocked && <p className="text-center text-xs text-[#6B7280]">{blockedText}</p>}
            </>
          )}

          {!closed && !noCodeMode && !released && state === "ready" && (
            <>
              <button
                type="button"
                onClick={onEnterCode}
                disabled={busy !== null || blocked}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                <KeyRound className="h-4 w-4" />
                Confirmar entrega
              </button>
              {blocked && <p className="text-center text-xs text-[#6B7280]">{blockedText}</p>}
              {attemptsLeft < MAX_ATTEMPTS && (
                <p className="text-center text-xs font-semibold text-amber-800">
                  {attemptsLeft === 1 ? "Te queda 1 intento." : `Te quedan ${attemptsLeft} intentos.`}
                </p>
              )}
            </>
          )}

          {!closed && !noCodeMode && state === "locked" && (
            <Box tone="error" icon={<Lock className="h-4 w-4" />} title="Código bloqueado">
              Se escribió mal 5 veces. Solo la tienda puede liberar esta entrega.
            </Box>
          )}

          {!closed && !noCodeMode && state === "missing" && (
            <Box tone="warn" icon={<KeyRound className="h-4 w-4" />} title="Este pedido no tiene código">
              Avisa a la tienda para que se lo envíe al cliente o libere la entrega.
            </Box>
          )}

          {!closed && !noCodeMode && releaseStatus === "REQUESTED" && (
            <Box tone="warn" icon={<Clock className="h-4 w-4" />} title="Esperando a la tienda">
              Pediste entregar sin código. {state === "ready" ? "Si el cliente encuentra su código, puedes usarlo igual." : ""}
            </Box>
          )}

          {!closed && !noCodeMode && releaseStatus === "REJECTED" && state !== "locked" && (
            <Box tone="error" icon={<XCircle className="h-4 w-4" />} title="La tienda no liberó la entrega">
              Pide al cliente su código de entrega.
            </Box>
          )}

          {canAskRelease && (
            <button
              type="button"
              onClick={() => void run("release", onRequestRelease)}
              disabled={busy !== null}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#156588] bg-white px-4 py-3 text-sm font-semibold text-[#156588] disabled:opacity-40"
            >
              {busy === "release" && <Loader2 className="h-4 w-4 animate-spin" />}
              {state === "locked" ? "Pedir a la tienda que libere la entrega" : "El cliente no tiene su código"}
            </button>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
              {error}
            </p>
          )}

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
