"use client";

import { useState } from "react";
import { Banknote, Camera, Loader2, Smartphone, X } from "lucide-react";
import { compressPhoto } from "./actions";
import { money } from "./format";
import PayToBlock from "./PayToBlock";
import { readPhotoMeta, rememberPhotoMeta } from "./photoMeta";
import type { RepartidorCollectKind, RepartidorOrder, RepartidorPayTo, RepartidorVoucherMethod } from "./types";
import type { ActionResult } from "./useRepPortal";

export const VOUCHER_METHODS: Array<{ value: RepartidorVoucherMethod; label: string }> = [
  { value: "YAPE", label: "Yape" },
  { value: "PLIN", label: "Plin" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
];

/** Monto escrito por el repartidor: acepta coma decimal. null si no es un número mayor que 0 con 2 decimales. */
export function parseAmount(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100) / 100 === value ? value : null;
}

export interface CollectInput {
  kind: RepartidorCollectKind;
  method: RepartidorVoucherMethod | null;
  amount: number | null;
  photo: Blob | null;
}

interface CollectSheetProps {
  order: RepartidorOrder;
  kind: RepartidorCollectKind;
  onClose: () => void;
  onSubmit: (input: CollectInput) => Promise<ActionResult>;
  onDone: (result: ActionResult) => void;
  /** Entrega validada: medios de pago del negocio para que el cliente pague a la tienda, y ubicación en la foto. */
  payTo?: RepartidorPayTo | null;
  withLocation?: boolean;
}

// Parte 4: el repartidor registra lo que cobró. Efectivo o voucher (Yape/Plin/transferencia con foto). Queda «por
// validar» en Finanzas; con el saldo cubierto ya puede confirmar la entrega con el código del cliente.
export default function CollectSheet({ order, kind, onClose, onSubmit, onDone, payTo = null, withLocation = false }: CollectSheetProps) {
  const voucher = kind === "VOUCHER";
  // Si la tienda oculta los montos, no se pide monto: el servidor toma el saldo sin cubrir.
  const showAmount = order.uncoveredAmount !== null;
  const [amountText, setAmountText] = useState(showAmount ? String(order.uncoveredAmount) : "");
  const [method, setMethod] = useState<RepartidorVoucherMethod | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = showAmount ? parseAmount(amountText) : null;
  const amountProblem =
    !showAmount ? null
    : amount === null ? "Escribe el monto que te pagó."
    : order.uncoveredAmount !== null && amount > order.uncoveredAmount + 0.005 ? `El monto pasa del saldo por cobrar (${money(order.uncoveredAmount)}).`
    : null;
  const canSend = !busy && !amountProblem && (!voucher || (method !== null && photo !== null));

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const [small, meta] = await Promise.all([compressPhoto(file), readPhotoMeta(file, withLocation)]);
      const compressed = rememberPhotoMeta(small, meta);
      if (preview) URL.revokeObjectURL(preview);
      setPhoto(compressed);
      setPreview(URL.createObjectURL(compressed));
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  async function submit() {
    if (!canSend) return;
    setBusy(true);
    setError(null);
    const result = await onSubmit({ kind, method: voucher ? method : null, amount, photo: voucher ? photo : null });
    setBusy(false);
    if (result.kind === "rejected") setError(result.message);
    else onDone(result);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="collect-title">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-6 font-sans">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="collect-title" className="font-heading text-lg font-bold text-[#1F2937]">
              {voucher ? "Me pagó con Yape/Plin" : "Me pagó en efectivo"}
            </h2>
            <p className="text-xs text-[#6B7280]">
              {order.orderNumber} · {order.customerName}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Cerrar" className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex items-start gap-2 rounded-lg bg-[#C0DDDE] px-3 py-2 text-xs font-medium text-[#027778]">
          {voucher ? <Smartphone className="mt-0.5 h-4 w-4 shrink-0" /> : <Banknote className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>
            {voucher
              ? "Toma una foto clara del voucher donde se vea el monto y la fecha. La tienda lo valida."
              : "Registra solo el efectivo que ya tienes en la mano. Lo entregas a la tienda al cerrar el día."}
          </span>
        </div>

        {voucher && payTo && <PayToBlock payTo={payTo} title="El cliente paga a la tienda" />}

        {voucher && (
          <>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Medio de pago</p>
            <div className="mb-4 grid grid-cols-3 gap-2">
              {VOUCHER_METHODS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setMethod(item.value)}
                  aria-pressed={method === item.value}
                  className={`rounded-lg border px-2 py-3 text-sm font-semibold ${
                    method === item.value ? "border-[#4C2FB5] bg-[#EDE9FA] text-[#4C2FB5]" : "border-gray-200 bg-white text-[#1F2937]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </>
        )}

        {showAmount && (
          <>
            <label htmlFor="collect-amount" className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Monto que te pagó (saldo {money(order.uncoveredAmount ?? 0)})
            </label>
            <div className="mb-1 flex items-center rounded-lg border border-gray-200 px-3 focus-within:border-[#4C2FB5]">
              <span className="text-sm font-semibold text-[#6B7280]">S/</span>
              <input
                id="collect-amount"
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(event) => setAmountText(event.target.value.replace(/[^\d.,]/g, "").slice(0, 10))}
                className="w-full bg-transparent px-2 py-3 font-heading text-lg font-bold text-[#1F2937] focus:outline-none"
              />
            </div>
            <p className={`mb-4 text-xs ${amountProblem ? "font-semibold text-red-700" : "text-[#6B7280]"}`}>
              {amountProblem ?? "Si te pagó una parte, escribe solo lo que recibiste."}
            </p>
          </>
        )}

        {voucher && (
          <>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Foto del voucher</p>
            <label className="mb-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#156588] bg-[#F3F4F6] px-4 py-3 text-sm font-semibold text-[#156588]">
              <Camera className="h-4 w-4" />
              {photo ? "Cambiar foto" : "Tomar foto del voucher"}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                data-testid="voucher-photo"
                onChange={(event) => void pickPhoto(event.target.files?.[0])}
              />
            </label>
            {preview && (
              // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
              <img src={preview} alt="Foto del voucher" className="mb-4 max-h-48 w-full rounded-lg object-contain bg-[#F3F4F6]" />
            )}
          </>
        )}

        {error && (
          <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSend}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {busy ? "Enviando…" : voucher ? "Enviar" : "Registrar efectivo"}
        </button>
      </div>
    </div>
  );
}
