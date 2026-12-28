"use client";

import { useState } from "react";
import { CloudUpload, Loader2 } from "lucide-react";
import PhotoPicker from "./PhotoPicker";
import type { RepartidorOrder } from "./types";

interface DeliveredPhotoProps {
  order: RepartidorOrder;
  onRetry: () => void;
  onAdd: (photo: Blob) => Promise<void>;
  withLocation?: boolean;
}

/** Un pedido entregado cuya foto todavía no llegó a la tienda. */
export function photoMissing(order: RepartidorOrder): boolean {
  const state = typeof order.photo === "string" ? order.photo : order.photo?.state;
  return order.status === "DELIVERED" && (Boolean(order.photoWaiting) || state === "PENDING");
}

// Foto de una entrega ya registrada: sube sola; si el celular la perdió o el servidor no la aceptó, se toma otra acá.
export default function DeliveredPhoto({ order, onRetry, onAdd, withLocation = false }: DeliveredPhotoProps) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  if (!photoMissing(order)) return null;

  if (order.photoWaiting) {
    return (
      <div data-testid="rep-photo-waiting" className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
        <CloudUpload className="h-4 w-4 shrink-0" />
        <span className="flex-1">La foto se está subiendo. No cierres el link.</span>
        <button type="button" onClick={onRetry} className="shrink-0 underline">
          Reintentar ahora
        </button>
      </div>
    );
  }

  return (
    <div data-testid="rep-photo-missing" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <p className="mb-2 text-xs font-semibold text-amber-900">
        {order.photoError ? `La foto no se guardó: ${order.photoError}` : "Falta la foto de esta entrega."}
      </p>
      <PhotoPicker
        photo={photo}
        onChange={setPhoto}
        title="Foto de la entrega"
        kind="entrega"
        orderId={order.orderId}
        testId="delivered-photo"
        disabled={busy}
        withLocation={withLocation}
      />
      {photo && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onAdd(photo);
            setPhoto(null);
            setBusy(false);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Subir foto
        </button>
      )}
    </div>
  );
}
