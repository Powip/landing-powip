"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, X } from "lucide-react";
import DeliveryPhotoField, { type DeliveryProof } from "./DeliveryPhotoField";
import type { RepartidorDelivered, RepartidorOrder } from "./types";
import type { CodeResult } from "./useRepPortal";

interface ReleasedSheetProps {
  order: RepartidorOrder;
  onClose: () => void;
  onSubmit: (proof: DeliveryProof) => Promise<CodeResult<RepartidorDelivered>>;
  onDelivered: (result: RepartidorDelivered) => void;
  /** Entrega validada: guarda la ubicación del celular junto a la foto. */
  withLocation?: boolean;
  /** La tienda no pide código: la hoja se llama «Confirmar entrega» y no habla de liberación. */
  noCodeRequired?: boolean;
  /** false = la tienda no pide foto en esta entrega: se confirma sin ella (si la toma, se guarda). Por defecto se pide. */
  requirePhoto?: boolean;
}

// «Entregar (liberado por la tienda)»: sin código, pero con la misma foto de la entrega (obligatoria salvo que la tienda no la pida).
export default function ReleasedSheet({ order, onClose, onSubmit, onDelivered, withLocation = false, noCodeRequired = false, requirePhoto = true }: ReleasedSheetProps) {
  const [proof, setProof] = useState<DeliveryProof | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!proof || saving) return;
    setSaving(true);
    setError(null);
    const result = await onSubmit(proof);
    setSaving(false);
    if (result.ok) onDelivered(result.data);
    else setError(result.message);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="released-title">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-6 font-sans">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="released-title" className="font-heading text-lg font-bold text-[#1F2937]">{noCodeRequired ? "Confirmar entrega" : "Entregar sin código"}</h2>
            <p className="text-xs text-[#6B7280]">
              {order.orderNumber} · {order.customerName}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Cerrar" className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <DeliveryPhotoField orderId={order.orderId} onChange={setProof} disabled={saving} withLocation={withLocation} required={requirePhoto} />

        {error && (
          <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={!proof || saving}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          {saving ? "Enviando…" : "Confirmar entrega"}
        </button>
        {proof && "photo" in proof && <p className="mt-2 text-center text-xs text-[#6B7280]">La foto se sube sola, no cierres el link.</p>}
      </div>
    </div>
  );
}
