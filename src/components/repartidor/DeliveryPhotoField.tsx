"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera } from "lucide-react";
import { compressPhoto } from "./actions";

interface DeliveryPhotoFieldProps {
  photo: Blob | null;
  onChange: (photo: Blob | null) => void;
  disabled?: boolean;
}

// Foto obligatoria de la entrega: sin ella el repartidor no puede confirmar (la tienda la ve como evidencia).
export default function DeliveryPhotoField({ photo, onChange, disabled }: DeliveryPhotoFieldProps) {
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      onChange(await compressPhoto(file));
    } catch (problem) {
      setError((problem as Error).message);
    }
  }

  return (
    <div className="mb-4">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Foto de la entrega (obligatoria)</p>
      <label
        className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#156588] bg-[#F3F4F6] px-4 py-3 text-sm font-semibold text-[#156588] ${
          disabled ? "pointer-events-none opacity-40" : ""
        }`}
      >
        <Camera className="h-4 w-4" />
        {photo ? "Cambiar foto" : "Tomar foto de la entrega"}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          data-testid="delivery-photo"
          disabled={disabled}
          onChange={(event) => void pick(event.target.files?.[0])}
        />
      </label>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
        <img src={preview} alt="Foto de la entrega" className="mt-3 max-h-40 w-full rounded-lg object-cover" />
      )}
      {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
