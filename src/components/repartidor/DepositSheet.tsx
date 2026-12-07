"use client";

import { useState } from "react";
import { Camera, CheckCircle2, Clock, Loader2, Upload, X, XCircle } from "lucide-react";
import { compressPhoto } from "./actions";
import { parseAmount, VOUCHER_METHODS } from "./CollectSheet";
import { money, timeLabel } from "./format";
import PayToBlock from "./PayToBlock";
import { readPhotoMeta, rememberPhotoMeta } from "./photoMeta";
import type { RepartidorCashDeposit, RepartidorDepositStatus, RepartidorPayTo, RepartidorVoucherMethod } from "./types";
import type { RepPortalState } from "./useRepPortal";

const DEPOSIT_STATUS: Record<RepartidorDepositStatus, { label: string; className: string; Icon: typeof Clock }> = {
  PENDING: { label: "Por validar", className: "bg-amber-50 text-amber-800", Icon: Clock },
  APPROVED: { label: "Aprobado", className: "bg-[#C0DDDE] text-[#027778]", Icon: CheckCircle2 },
  REJECTED: { label: "Rechazado", className: "bg-red-50 text-red-700", Icon: XCircle },
};

interface DepositSummaryCardProps {
  summary: RepartidorCashDeposit;
  /** null: el link ya no acepta comprobantes (anulado). */
  onUpload: (() => void) | null;
}

// Entrega validada: efectivo del link y sus comprobantes. Mientras falte depositar, el día no se cierra y la tienda no
// puede dar por conformes las entregas cobradas en efectivo.
export function DepositSummaryCard({ summary, onUpload }: DepositSummaryCardProps) {
  if (summary.cashExpected <= 0 && summary.deposits.length === 0) return null;
  const done = summary.missing <= 0.005;
  return (
    <section data-testid="rep-deposit-card" className="mb-3 rounded-lg border border-gray-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Efectivo para la tienda</p>
          <p className="font-heading text-base font-bold text-[#1F2937]">
            Cobraste {money(summary.cashExpected)} · depositaste {money(summary.deposited)}
          </p>
        </div>
        {done ? (
          <span className="rounded-full bg-[#C0DDDE] px-2 py-0.5 text-[11px] font-semibold text-[#027778]">Completo</span>
        ) : (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Falta {money(summary.missing)}</span>
        )}
      </div>
      {!done && (
        <p className="mt-1 text-xs text-[#6B7280]">
          Yapea o deposita el efectivo a la tienda y sube la foto del comprobante. Sin comprobante no puedes cerrar el día.
        </p>
      )}
      {summary.deposits.length > 0 && (
        <ul className="mt-2 space-y-1">
          {summary.deposits.map((item) => {
            const status = DEPOSIT_STATUS[item.status];
            return (
              <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#F3F4F6] px-2 py-1.5 text-xs">
                <span className="text-[#1F2937]">
                  {money(item.amount)} · {item.method} · {timeLabel(item.createdAt)}
                  {item.status === "REJECTED" && item.reviewReason && <span className="block text-red-700">Motivo: {item.reviewReason}</span>}
                </span>
                <span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${status.className}`}>
                  <status.Icon className="h-3 w-3" /> {status.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {!done && onUpload && (
        <button
          type="button"
          onClick={onUpload}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white"
        >
          <Upload className="h-4 w-4" /> Subir comprobante del depósito
        </button>
      )}
    </section>
  );
}

interface DepositSheetProps {
  summary: RepartidorCashDeposit;
  payTo: RepartidorPayTo | null;
  onClose: () => void;
  onSubmit: RepPortalState["deposit"];
  onDone: (message: string) => void;
}

/** Foto del comprobante con la que el repartidor rinde el efectivo cobrado. La tienda la aprueba en «Entregas por validar». */
export default function DepositSheet({ summary, payTo, onClose, onSubmit, onDone }: DepositSheetProps) {
  const [amountText, setAmountText] = useState(summary.missing > 0 ? String(summary.missing) : "");
  const [method, setMethod] = useState<RepartidorVoucherMethod | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amount = parseAmount(amountText);
  const amountProblem = amount === null ? "Escribe el monto que depositaste." : null;
  const canSend = !busy && !amountProblem && method !== null && photo !== null;

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const [small, meta] = await Promise.all([compressPhoto(file), readPhotoMeta(file, false)]);
      const compressed = rememberPhotoMeta(small, meta);
      if (preview) URL.revokeObjectURL(preview);
      setPhoto(compressed);
      setPreview(URL.createObjectURL(compressed));
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  async function submit() {
    if (!canSend || amount === null || method === null || photo === null) return;
    setBusy(true);
    setError(null);
    const result = await onSubmit({ method, amount, photo });
    setBusy(false);
    if (!result.ok) setError(result.message);
    else onDone(result.data.message);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="deposit-title">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-6 font-sans">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="deposit-title" className="font-heading text-lg font-bold text-[#1F2937]">
              Comprobante del depósito
            </h2>
            <p className="text-xs text-[#6B7280]">Falta depositar {money(summary.missing)}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Cerrar" className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6]">
            <X className="h-5 w-5" />
          </button>
        </div>

        {payTo && <PayToBlock payTo={payTo} title="Deposita a la tienda" />}

        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Cómo depositaste</p>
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

        <label htmlFor="deposit-amount" className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
          Monto depositado
        </label>
        <div className="mb-1 flex items-center rounded-lg border border-gray-200 px-3 focus-within:border-[#4C2FB5]">
          <span className="text-sm font-semibold text-[#6B7280]">S/</span>
          <input
            id="deposit-amount"
            type="text"
            inputMode="decimal"
            value={amountText}
            onChange={(event) => setAmountText(event.target.value.replace(/[^\d.,]/g, "").slice(0, 10))}
            className="w-full bg-transparent px-2 py-3 font-heading text-lg font-bold text-[#1F2937] focus:outline-none"
          />
        </div>
        <p className={`mb-4 text-xs ${amountProblem ? "font-semibold text-red-700" : "text-[#6B7280]"}`}>
          {amountProblem ?? "Escribe el monto exacto que se ve en el comprobante."}
        </p>

        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Foto del comprobante</p>
        <label className="mb-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#156588] bg-[#F3F4F6] px-4 py-3 text-sm font-semibold text-[#156588]">
          <Camera className="h-4 w-4" />
          {photo ? "Cambiar foto" : "Foto del comprobante"}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            data-testid="deposit-photo"
            onChange={(event) => void pickPhoto(event.target.files?.[0])}
          />
        </label>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
          <img src={preview} alt="Foto del comprobante" className="mb-4 max-h-48 w-full rounded-lg bg-[#F3F4F6] object-contain" />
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
          {busy ? "Enviando…" : "Enviar comprobante"}
        </button>
      </div>
    </div>
  );
}
