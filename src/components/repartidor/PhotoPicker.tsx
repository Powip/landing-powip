"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Camera, Image as ImageIcon, Loader2, Trash2 } from "lucide-react";
import { compressPhoto } from "./actions";
import type { PhotoFailure, PhotoKind } from "./photoFailures";
import { readPhotoMeta, rememberPhotoMeta } from "./photoMeta";

/** La página lo conecta con el portal para avisar a la tienda de las fotos que fallan. */
export const PhotoFailureContext = createContext<(failure: PhotoFailure) => void>(() => undefined);

interface PhotoPickerProps {
  photo: Blob | null;
  onChange: (photo: Blob | null) => void;
  title: string;
  hint?: string;
  /** Para qué es la foto y de qué pedido (en el aviso a la tienda si falla). */
  kind: PhotoKind;
  orderId?: string;
  testId: string;
  disabled?: boolean;
  /** Guarda la ubicación del celular al elegir la foto (pide permiso de GPS). */
  withLocation?: boolean;
}

export function photoSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Única entrada de fotos del portal: cámara o galería, reducida en el celular antes de subir.
export default function PhotoPicker({
  photo, onChange, title, hint, kind, orderId, testId, disabled = false, withLocation = false,
}: PhotoPickerProps) {
  const report = useContext(PhotoFailureContext);
  const [error, setError] = useState<string | null>(null);
  const [original, setOriginal] = useState(0);
  const [busy, setBusy] = useState(false);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setError(null);
    setBusy(true);
    const started = Date.now();
    try {
      const [compressed, meta] = await Promise.all([compressPhoto(file), readPhotoMeta(file, withLocation)]);
      setOriginal(file.size);
      onChange(rememberPhotoMeta(compressed, meta));
    } catch (problem) {
      setError((problem as Error).message);
      report({ kind, orderId, step: file.size ? "reducir" : "elegir", sizeBytes: file.size, mime: file.type || undefined, elapsedMs: Date.now() - started });
    } finally {
      // Permite volver a elegir el mismo archivo.
      input.value = "";
      setBusy(false);
    }
  }

  const off = disabled || busy;
  const button = `flex cursor-pointer items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold ${off ? "pointer-events-none opacity-40" : ""}`;

  return (
    <div className="mb-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">{title}</p>
      {hint && <p className="mt-0.5 text-xs text-[#6B7280]">{hint}</p>}

      {photo && preview && (
        <div className="mt-2 flex items-center gap-3 rounded-lg border border-gray-200 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) */}
          <img src={preview} alt={title} className="h-16 w-16 shrink-0 rounded-md bg-[#F3F4F6] object-cover" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-semibold text-[#027778]">Foto lista</p>
            <p className="text-xs text-[#6B7280]">
              {original > photo.size ? `${photoSize(original)} → ${photoSize(photo.size)}` : photoSize(photo.size)}
            </p>
          </div>
          <button type="button" onClick={() => onChange(null)} disabled={off} aria-label="Quitar foto" className="rounded-lg p-2 text-red-600 disabled:opacity-40">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className={`${button} bg-[#4C2FB5] text-white`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          Tomar foto
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            data-testid={testId}
            disabled={off}
            onChange={(event) => void pick(event.currentTarget)}
          />
        </label>
        <label className={`${button} border border-gray-200 bg-white text-[#1F2937]`}>
          <ImageIcon className="h-4 w-4" />
          Elegir de galería
          <input
            type="file"
            accept="image/*"
            className="hidden"
            data-testid={`${testId}-gallery`}
            disabled={off}
            onChange={(event) => void pick(event.currentTarget)}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
