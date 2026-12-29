"use client";

import { useEffect, useState } from "react";
import PhotoPicker from "./PhotoPicker";

/**
 * Prueba de la entrega: la foto, o por qué no se pudo tomar. `skipPhoto`: la tienda no pide foto en esta entrega y el
 * repartidor no la tomó; se confirma sin ella.
 */
export type DeliveryProof = { photo: Blob } | { noPhotoReason: string } | { skipPhoto: true };

const MIN_REASON = 3;

interface DeliveryPhotoFieldProps {
  orderId: string;
  onChange: (proof: DeliveryProof | null) => void;
  disabled?: boolean;
  /** Entrega validada: guarda también la ubicación del celular al tomar la foto (pide permiso de GPS). */
  withLocation?: boolean;
  /** false = la tienda no pide foto en esta entrega: es opcional y se puede confirmar sin ella. Por defecto se pide. */
  required?: boolean;
}

// Foto de la entrega. Si la tienda la pide y la cámara no funciona, el repartidor explica por qué: la tienda lo ve y puede
// subir la foto que le mande por WhatsApp. Si la tienda no la pide, es opcional: sin foto se confirma igual.
export default function DeliveryPhotoField({ orderId, onChange, disabled, withLocation = false, required = true }: DeliveryPhotoFieldProps) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [cannot, setCannot] = useState(false);
  const [reason, setReason] = useState("");

  // Foto opcional: la prueba queda lista desde el inicio («sin foto») y cambia a la foto si el repartidor la toma.
  useEffect(() => {
    if (!required) onChange({ skipPhoto: true });
    else if (photo === null && !cannot) onChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo reacciona al cambio de `required`
  }, [required]);

  const emitReason = (text: string) => onChange(text.trim().length >= MIN_REASON ? { noPhotoReason: text.trim() } : null);

  if (cannot) {
    return (
      <div className="mb-4">
        <label htmlFor="no-photo-reason" className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
          ¿Por qué no puedes tomar la foto?
        </label>
        <input
          id="no-photo-reason"
          type="text"
          value={reason}
          maxLength={200}
          disabled={disabled}
          placeholder="Ej.: la cámara no abre"
          onChange={(event) => {
            setReason(event.target.value);
            emitReason(event.target.value);
          }}
          className="w-full rounded-lg border border-gray-200 px-3 py-3 text-sm text-[#1F2937] focus:border-[#4C2FB5] focus:outline-none"
        />
        <p className="mt-1.5 text-xs text-[#6B7280]">La tienda lo verá y puede subir la foto que le mandes por WhatsApp.</p>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setCannot(false);
            onChange(photo ? { photo } : null);
          }}
          className="mt-2 text-sm font-semibold text-[#4C2FB5] underline"
        >
          Sí puedo, volver a la foto
        </button>
      </div>
    );
  }

  return (
    <div className="mb-4">
      <PhotoPicker
        photo={photo}
        onChange={(next) => {
          setPhoto(next);
          onChange(next ? { photo: next } : required ? null : { skipPhoto: true });
        }}
        title={required ? "Foto de la entrega (obligatoria)" : "Foto de la entrega (opcional)"}
        hint={`El paquete con el cliente o en la puerta.${withLocation ? " Se guarda la hora y tu ubicación." : ""}`}
        kind="entrega"
        orderId={orderId}
        testId="delivery-photo"
        disabled={disabled}
        withLocation={withLocation}
      />
      {required && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setCannot(true);
            emitReason(reason);
          }}
          className="-mt-2 text-sm font-semibold text-[#4C2FB5] underline"
        >
          No puedo tomar la foto
        </button>
      )}
    </div>
  );
}
