"use client";

import { useState } from "react";

/** Cuerpo del «Recibí»: la llave privada del link (?k=) o los últimos 4 dígitos del celular. null si no hay ninguna. */
export function receiptBody(accessKey: string, phoneLast4: string): { k: string } | { p: string } | null {
  if (accessKey) return { k: accessKey };
  return /^\d{4}$/.test(phoneLast4) ? { p: phoneLast4 } : null;
}

/** «7 dic, 14:32» en hora de Lima. */
function whenLabel(iso: string): string {
  return new Date(iso).toLocaleString("es-PE", {
    timeZone: "America/Lima",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

interface ReceiptConfirmProps {
  orderNumber: string;
  apiBase: string | undefined;
  accessKey: string;
  /** Últimos 4 dígitos que el cliente ya escribió en la página (para ver su clave), si los hay. */
  phoneLast4: string;
  receipt: { available: boolean; confirmedAt: string | null };
  onConfirmed: () => void;
}

// Entrega validada: «Recibí» opcional del cliente. Solo vale con su link privado o con los últimos 4 dígitos de su
// celular; saber el número de pedido no alcanza. La tienda lo ve al revisar la entrega, pero no la cierra por sí solo.
export default function ReceiptConfirm({ orderNumber, apiBase, accessKey, phoneLast4, receipt, onConfirmed }: ReceiptConfirmProps) {
  const [digits, setDigits] = useState(phoneLast4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneAt, setDoneAt] = useState<string | null>(null);
  const confirmedAt = receipt.confirmedAt ?? doneAt;

  if (confirmedAt) {
    return (
      <div data-testid="receipt-confirmed" className="bg-white/5 backdrop-blur-lg rounded-3xl p-6 border border-green-500/30 text-center">
        <p className="text-green-300 font-semibold">✓ Confirmaste que recibiste tu pedido</p>
        <p className="text-white/50 text-xs mt-1">{whenLabel(confirmedAt)} · Gracias por avisar.</p>
      </div>
    );
  }
  if (!receipt.available) return null;

  const body = receiptBody(accessKey, digits);
  const askDigits = !accessKey;

  const confirm = async () => {
    if (!body || !apiBase) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/tracking/${encodeURIComponent(orderNumber)}/confirmar-recepcion`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError(
          res.status === 429
            ? "Demasiados intentos. Espera unos minutos."
            : askDigits
              ? "Los dígitos no coinciden con el celular del pedido."
              : "No pudimos confirmar la recepción. Intenta de nuevo.",
        );
        return;
      }
      const json = (await res.json().catch(() => null)) as { confirmedAt?: string } | null;
      setDoneAt(json?.confirmedAt ?? new Date().toISOString());
      onConfirmed();
    } catch {
      setError("Error de conexión al confirmar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid="receipt-confirm" className="bg-white/5 backdrop-blur-lg rounded-3xl p-6 border border-white/10 text-center space-y-3">
      <p className="text-white font-semibold">¿Ya recibiste tu pedido?</p>
      <p className="text-white/50 text-xs">Si ya lo tienes en tus manos, confírmalo. Es opcional y ayuda a la tienda.</p>
      {askDigits && (
        <label className="block text-left text-white/70 text-xs">
          Últimos 4 dígitos de tu celular
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={digits}
            onChange={(event) => setDigits(event.target.value.replace(/\D/g, "").slice(0, 4))}
            className="mt-1 w-full rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-center text-lg tracking-[0.5em] text-white"
            aria-label="Últimos 4 dígitos de tu celular"
          />
        </label>
      )}
      <button
        type="button"
        onClick={() => void confirm()}
        disabled={busy || !body}
        className="w-full border border-green-500/40 text-green-300 font-bold py-3 rounded-2xl disabled:opacity-50"
      >
        {busy ? "Confirmando..." : "✓ Recibí mi pedido"}
      </button>
      {error && <p className="text-red-400 text-sm">{error}</p>}
    </div>
  );
}
