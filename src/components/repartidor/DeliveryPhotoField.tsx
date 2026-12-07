"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera } from "lucide-react";
import { compressPhoto } from "./actions";
import { readPhotoMeta, rememberPhotoMeta } from "./photoMeta";

interface DeliveryPhotoFieldProps {
  photo: Blob | null;
  onChange: (photo: Blob | null) => void;
  disabled?: boolean;
  /** Entrega validada: guarda también la ubicación del celular al tomar la foto (pide permiso de GPS). */
  withLocation?: boolean;
}

// Foto obligatoria de la entrega: sin ella el repartidor no puede confirmar (la tienda la ve como evidencia).
export default function DeliveryPhotoField({ photo, onChange, disabled, withLocation = false }: DeliveryPhotoFieldProps) {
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
      // La hora del archivo va siempre; la ubicación solo en links con revisión de la tienda.
      const [compressed, meta] = await Promise.all([compressPhoto(file), readPhotoMeta(file, withLocation)]);
      onChange(rememberPhotoMeta(compressed, meta));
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
      {withLocation && (
        <p className="mt-2 text-xs text-[#6B7280]">Usa la cámara en el lugar de la entrega. Se guarda la hora y tu ubicación.</p>
      )}
      {error && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
