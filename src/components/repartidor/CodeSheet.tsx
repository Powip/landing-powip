"use client";

import { useEffect, useRef, useState } from "react";
import { KeyRound, Loader2, X } from "lucide-react";
import DeliveryPhotoField, { type DeliveryProof } from "./DeliveryPhotoField";
import type { RepartidorDelivered, RepartidorOrder } from "./types";
import type { CodeResult } from "./useRepPortal";

const LENGTH = 4;

interface CodeSheetProps {
  order: RepartidorOrder;
  onClose: () => void;
  onSubmit: (codigo: string, proof: DeliveryProof) => Promise<CodeResult<RepartidorDelivered>>;
  onDelivered: (result: RepartidorDelivered) => void;
  /** Entrega validada: guarda la ubicación del celular junto a la foto. */
  withLocation?: boolean;
  /** false = la tienda no pide foto en esta entrega: se puede confirmar solo con el código. Por defecto se pide. */
  requirePhoto?: boolean;
}

/** Deja solo dígitos y como máximo 4 (sirve para pegar «7 2 8 4» o el código desde un SMS). */
export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, LENGTH);
}

// Parte 3: el repartidor escribe el código que le dicta el cliente. 4 casillas numéricas: el foco avanza solo y
// al completar los 4 dígitos se valida en el servidor. El servidor cuenta los intentos (5 errores bloquean).
export default function CodeSheet({ order, onClose, onSubmit, onDelivered, withLocation = false, requirePhoto = true }: CodeSheetProps) {
  const [digits, setDigits] = useState<string[]>(() => Array(LENGTH).fill(""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [proof, setProof] = useState<DeliveryProof | null>(null);
  const hasPhoto = proof !== null && "photo" in proof;
  const inputs = useRef<Array<HTMLInputElement | null>>([]);
  const code = digits.join("");

  // Los dígitos se habilitan con la foto (o el motivo de por qué no hay): al tomarla, el foco pasa a la primera casilla.
  // Sin foto obligatoria están habilitados desde el inicio.
  // Con la foto opcional, la prueba «sin foto» llega justo después de abrir: ahí se enfoca (no con cualquier motivo escrito).
  const skipped = !requirePhoto && proof !== null;
  useEffect(() => {
    if (hasPhoto || skipped) inputs.current[0]?.focus();
  }, [hasPhoto, skipped]);

  const submit = async (value: string) => {
    if (saving || value.length !== LENGTH || !proof) return;
    setSaving(true);
    setError(null);
    const result = await onSubmit(value, proof);
    setSaving(false);
    if (result.ok) {
      onDelivered(result.data);
      return;
    }
    setError(result.message);
    setDigits(Array(LENGTH).fill(""));
    // Bloqueado (423 código, 429 link): ya no tiene sentido escribir otro código.
    if (result.status === 423 || result.status === 429) setLocked(true);
    else setTimeout(() => inputs.current[0]?.focus(), 0);
  };

  const fill = (start: number, text: string) => {
    const typed = onlyDigits(text);
    const next = [...digits];
    if (!typed) {
      next[start] = "";
      setDigits(next);
      return;
    }
    for (let i = 0; i < typed.length && start + i < LENGTH; i += 1) next[start + i] = typed[i];
    setDigits(next);
    setError(null);
    const joined = next.join("");
    if (joined.length === LENGTH && next.every(Boolean)) void submit(joined);
    else inputs.current[Math.min(start + typed.length, LENGTH - 1)]?.focus();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="code-title">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-6 font-sans">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="code-title" className="font-heading text-lg font-bold text-[#1F2937]">Código de entrega</h2>
            <p className="text-xs text-[#6B7280]">
              {order.orderNumber} · {order.customerName}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Cerrar" className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex items-start gap-2 rounded-lg bg-[#C0DDDE] px-3 py-2 text-xs font-medium text-[#027778]">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {requirePhoto
              ? "Toma la foto de la entrega y pide al cliente su código de 4 dígitos cuando ya tenga el pedido en sus manos."
              : "Pide al cliente su código de 4 dígitos cuando ya tenga el pedido en sus manos. La foto de la entrega es opcional."}
          </span>
        </div>

        <DeliveryPhotoField orderId={order.orderId} onChange={setProof} disabled={saving} withLocation={withLocation} required={requirePhoto} />

        <div className="mb-4 flex justify-center gap-3" data-testid="code-inputs">
          {digits.map((digit, index) => (
            <input
              // biome-ignore lint/suspicious/noArrayIndexKey: las 4 casillas son fijas
              key={index}
              ref={(element) => {
                inputs.current[index] = element;
              }}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete={index === 0 ? "one-time-code" : "off"}
              maxLength={LENGTH}
              value={digit}
              disabled={saving || locked || !proof}
              aria-label={`Dígito ${index + 1} de ${LENGTH}`}
              onChange={(event) => fill(index, event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Backspace" && !digit && index > 0) inputs.current[index - 1]?.focus();
                if (event.key === "Enter") void submit(code);
              }}
              className={`h-14 w-12 rounded-lg border-2 text-center font-heading text-2xl font-bold text-[#1F2937] focus:outline-none ${
                error ? "border-red-400 bg-red-50" : digit ? "border-[#4C2FB5] bg-[#4C2FB5]/5" : "border-gray-200 focus:border-[#4C2FB5]"
              }`}
            />
          ))}
        </div>

        {error && (
          <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void submit(code)}
          disabled={saving || locked || !proof || code.length !== LENGTH}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {saving ? "Validando…" : "Confirmar entrega"}
        </button>
        {hasPhoto && <p className="mt-2 text-center text-xs text-[#6B7280]">La foto se sube sola, no cierres el link.</p>}
      </div>
    </div>
  );
}
