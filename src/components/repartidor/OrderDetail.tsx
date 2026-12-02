"use client";

import { type ReactNode, useState } from "react";
import { ArrowLeft, CheckCircle2, Clock, KeyRound, Loader2, Lock, ShieldCheck, XCircle } from "lucide-react";
import OrderCard from "./OrderCard";
import type { RepartidorOrder } from "./types";

type Outcome = { ok: true } | { ok: false; message: string };

interface OrderDetailProps {
  order: RepartidorOrder;
  showCollectAmount: boolean;
  onBack: () => void;
  onFailed: () => void;
  /** Abre la hoja para escribir el código del cliente. */
  onEnterCode: () => void;
  /** El cliente no tiene su código: pedir a la tienda que libere la entrega. */
  onRequestRelease: () => Promise<Outcome>;
  /** La tienda ya liberó: marcar entregado sin código. */
  onDeliverReleased: () => Promise<Outcome>;
}

const MAX_ATTEMPTS = 5;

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
  onBack,
  onFailed,
  onEnterCode,
  onRequestRelease,
  onDeliverReleased,
}: OrderDetailProps) {
  const [busy, setBusy] = useState<"release" | "deliver" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closed = order.status === "DELIVERED" || order.cancelled;
  const { state, releaseStatus, attemptsLeft } = order.code;
  const released = releaseStatus === "APPROVED" && state === "ready";
  const canAskRelease = !closed && (state === "ready" || state === "locked") && releaseStatus !== "REQUESTED" && !released;

  const run = async (kind: "release" | "deliver", action: () => Promise<Outcome>) => {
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
          <OrderCard order={order} showCollectAmount={showCollectAmount} />

          {order.status === "DELIVERED" && (
            <Box tone="ok" icon={<CheckCircle2 className="h-4 w-4" />} title="Entrega registrada">
              {order.deliveredVia === "OWNER_RELEASE" ? "Liberada por la tienda, sin código." : "Confirmada con el código del cliente."}
            </Box>
          )}

          {!closed && released && (
            <>
              <Box tone="info" icon={<ShieldCheck className="h-4 w-4" />} title="La tienda liberó esta entrega">
                Puedes entregar sin el código del cliente.
              </Box>
              <button
                type="button"
                onClick={() => void run("deliver", onDeliverReleased)}
                disabled={busy !== null}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                {busy === "deliver" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Entregar (liberado por la tienda)
              </button>
            </>
          )}

          {!closed && !released && state === "ready" && (
            <>
              <button
                type="button"
                onClick={onEnterCode}
                disabled={busy !== null}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
              >
                <KeyRound className="h-4 w-4" />
                Confirmar entrega
              </button>
              {attemptsLeft < MAX_ATTEMPTS && (
                <p className="text-center text-xs font-semibold text-amber-800">
                  {attemptsLeft === 1 ? "Te queda 1 intento." : `Te quedan ${attemptsLeft} intentos.`}
                </p>
              )}
            </>
          )}

          {!closed && state === "locked" && (
            <Box tone="error" icon={<Lock className="h-4 w-4" />} title="Código bloqueado">
              Se escribió mal 5 veces. Solo la tienda puede liberar esta entrega.
            </Box>
          )}

          {!closed && state === "missing" && (
            <Box tone="warn" icon={<KeyRound className="h-4 w-4" />} title="Este pedido no tiene código">
              Avisa a la tienda para que se lo envíe al cliente o libere la entrega.
            </Box>
          )}

          {!closed && releaseStatus === "REQUESTED" && (
            <Box tone="warn" icon={<Clock className="h-4 w-4" />} title="Esperando a la tienda">
              Pediste entregar sin código. {state === "ready" ? "Si el cliente encuentra su código, puedes usarlo igual." : ""}
            </Box>
          )}

          {!closed && releaseStatus === "REJECTED" && state !== "locked" && (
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
