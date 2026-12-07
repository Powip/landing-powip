"use client";

import { useState } from "react";
import { Camera, X } from "lucide-react";
import { compressPhoto } from "./actions";
import { FAILURE_REASONS } from "./format";
import type { RepartidorFailureReason, RepartidorOrder } from "./types";
import type { ActionResult } from "./useRepPortal";

interface FailedSheetProps {
  order: RepartidorOrder;
  onClose: () => void;
  onSubmit: (input: { reason: RepartidorFailureReason; note: string | null; photo: Blob | null }) => Promise<ActionResult>;
  onDone: (result: ActionResult) => void;
}

// «No pude entregar» (parte 2): motivo, nota y foto opcional. El pedido sigue en la ruta; la tienda decide al cierre.
export default function FailedSheet({ order, onClose, onSubmit, onDone }: FailedSheetProps) {
  // «No conforme» lo pone la tienda: el repartidor elige su propio motivo desde cero.
  const [reason, setReason] = useState<RepartidorFailureReason | null>(order.failureReason === "STORE_REJECTED" ? null : order.failureReason);
  const [note, setNote] = useState(order.failureNote ?? "");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const noteRequired = reason === "OTRO";
  const canSend = reason !== null && (!noteRequired || note.trim().length >= 3) && !busy;

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressPhoto(file);
      if (preview) URL.revokeObjectURL(preview);
      setPhoto(compressed);
      setPreview(URL.createObjectURL(compressed));
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  async function submit() {
    if (!reason || !canSend) return;
    setBusy(true);
    setError(null);
    const result = await onSubmit({ reason, note: note.trim() || null, photo });
    setBusy(false);
    if (result.kind === "rejected") setError(result.message);
    else onDone(result);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="failed-title">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-6 font-sans">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="failed-title" className="font-heading text-lg font-bold text-[#1F2937]">No pude entregar</h2>
            <p className="text-xs text-[#6B7280]">
              {order.orderNumber} · {order.customerName}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Motivo</p>
        <div className="mb-4 grid grid-cols-1 gap-2">
          {FAILURE_REASONS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setReason(item.value)}
              aria-pressed={reason === item.value}
              className={`rounded-lg border px-4 py-3 text-left text-sm font-semibold ${
                reason === item.value
                  ? "border-[#4C2FB5] bg-[#EDE9FA] text-[#4C2FB5]"
                  : "border-gray-200 bg-white text-[#1F2937]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label htmlFor="failed-note" className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
          Nota {noteRequired ? "(obligatoria)" : "(opcional)"}
        </label>
        <textarea
          id="failed-note"
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, 400))}
          rows={3}
          placeholder="Ej.: toqué 3 veces y nadie abrió"
          className="mb-4 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm text-[#1F2937] focus:border-[#4C2FB5] focus:outline-none"
        />

        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Foto (opcional)</p>
        <label className="mb-4 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#156588] bg-[#F3F4F6] px-4 py-3 text-sm font-semibold text-[#156588]">
          <Camera className="h-4 w-4" />
          {photo ? "Cambiar foto" : "Tomar o elegir foto"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            data-testid="failed-photo"
            onChange={(event) => void pickPhoto(event.target.files?.[0])}
          />
        </label>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
          <img src={preview} alt="Foto adjunta" className="mb-4 max-h-40 w-full rounded-lg object-cover" />
        )}

        {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSend}
          className="w-full rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? "Enviando…" : "Registrar no entregado"}
        </button>
      </div>
    </div>
  );
}
