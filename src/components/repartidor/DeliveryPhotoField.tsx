"use client";

import { useState } from "react";
import PhotoPicker from "./PhotoPicker";

/** Prueba de la entrega: la foto, o por qué no se pudo tomar. */
export type DeliveryProof = { photo: Blob } | { noPhotoReason: string };

const MIN_REASON = 3;

interface DeliveryPhotoFieldProps {
  orderId: string;
  onChange: (proof: DeliveryProof | null) => void;
  disabled?: boolean;
  /** Entrega validada: guarda también la ubicación del celular al tomar la foto (pide permiso de GPS). */
  withLocation?: boolean;
}

// Foto obligatoria de la entrega. Si la cámara no funciona, el repartidor explica por qué: la tienda lo ve y puede subir
// la foto que le mande por WhatsApp.
export default function DeliveryPhotoField({ orderId, onChange, disabled, withLocation = false }: DeliveryPhotoFieldProps) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [cannot, setCannot] = useState(false);
  const [reason, setReason] = useState("");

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
          onChange(next ? { photo: next } : null);
        }}
        title="Foto de la entrega (obligatoria)"
        hint={`El paquete con el cliente o en la puerta.${withLocation ? " Se guarda la hora y tu ubicación." : ""}`}
        kind="entrega"
        orderId={orderId}
        testId="delivery-photo"
        disabled={disabled}
        withLocation={withLocation}
      />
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
    </div>
  );
}
