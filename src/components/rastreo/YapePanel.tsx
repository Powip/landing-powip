"use client";

import { useState } from "react";
import { Camera, Send } from "lucide-react";
import type { PaymentDestination } from "./types";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const BAD_FILE = "Sube la captura en JPG, PNG o WEBP, de hasta 5 MB.";

interface YapePanelProps {
  orderNumber: string;
  amount: number;
  destinations: PaymentDestination[];
  /** Token del link (`?t=`). Sin él se piden los últimos 4 dígitos del celular. */
  trackingToken: string;
  businessName?: string;
  onSubmitted: () => void;
}

/** Pago directo al Yape o cuenta de la tienda: el cliente paga, sube la captura y la tienda la valida en Powip. */
export default function YapePanel({
  orderNumber,
  amount,
  destinations,
  trackingToken,
  businessName,
  onSubmitted,
}: YapePanelProps) {
  const [selectedId, setSelectedId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [digits, setDigits] = useState("");
  const [uploading, setUploading] = useState(false);
  const [sent, setSent] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const destination = destinations.find((item) => item.id === selectedId) ?? destinations[0];
  if (!destination) return null;
  const isTransfer = destination.method === "TRANSFERENCIA";
  const ready = Boolean(file) && (Boolean(trackingToken) || digits.length === 4);

  const handleFile = (next: File | null) => {
    const valid = !next || (ALLOWED_TYPES.includes(next.type) && next.size <= MAX_BYTES);
    setUploadError(valid ? null : BAD_FILE);
    setFile(valid ? next : null);
  };

  const handleUpload = async () => {
    if (!file || !ready) return;
    setUploadError(null);
    setUploading(true);
    try {
      const form = new FormData();
      // Los campos van antes del archivo: el servidor los lee junto con él.
      form.append("destinationId", destination.id);
      if (trackingToken) form.append("t", trackingToken);
      else form.append("p", digits);
      form.append("comprobante", file);

      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/tracking/${orderNumber}/comprobante`,
        { method: "POST", body: form },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setUploadError(
          // El 413 lo genera el límite de subida y llega en inglés.
          res.status === 413
            ? BAD_FILE
            : typeof body?.message === "string" && res.status !== 404 && res.status < 500
              ? body.message
              : "No pudimos subir el comprobante. Intenta de nuevo.",
        );
        return;
      }
      setSent(true);
      onSubmitted();
    } catch {
      setUploadError("Error de conexión al subir el comprobante.");
    } finally {
      setUploading(false);
    }
  };

  if (sent) {
    return (
      <div role="status" className="bg-purple-500/10 border border-purple-500/20 rounded-3xl p-6">
        <p className="text-purple-100 font-semibold">Pago en revisión</p>
        <p className="text-purple-200 text-sm">Recibimos tu captura. La tienda la va a validar.</p>
      </div>
    );
  }

  return (
    <div className="bg-purple-500/10 border border-purple-500/20 rounded-3xl p-6 space-y-4">
      <p className="text-white font-semibold">Paga directo a {businessName || "la tienda"}</p>

      {destinations.length > 1 && (
        <div role="radiogroup" aria-label="¿Dónde vas a pagar?" className="flex flex-wrap gap-2">
          {destinations.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={item.id === destination.id}
              onClick={() => setSelectedId(item.id)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${item.id === destination.id
                  ? "bg-[#4C2FB5] text-white"
                  : "bg-black/20 text-white/60 hover:text-white"
                }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-1">
        <p className="text-white/50 text-xs">{destination.label}</p>
        {destination.phone && <p className="text-white font-bold text-lg">{destination.phone}</p>}
        {destination.bank && <p className="text-white text-sm">{destination.bank}</p>}
        {destination.accountNumber && (
          <p className="text-white font-bold text-lg break-all">{destination.accountNumber}</p>
        )}
        {destination.cci && <p className="text-white/70 text-sm break-all">CCI: {destination.cci}</p>}
        <p className="text-white/70 text-sm">Titular: {destination.holder}</p>
        {destination.instructions && <p className="text-white/50 text-xs">{destination.instructions}</p>}
      </div>

      {destination.qrUrl && (
        <img
          src={destination.qrUrl}
          alt={`QR de ${destination.label}`}
          className="w-40 h-40 mx-auto rounded-xl bg-white p-2 object-contain"
        />
      )}

      <ol className="space-y-2 text-white/80 text-sm list-decimal list-inside">
        <li>
          {isTransfer ? "Transfiere" : "Paga"} S/ {amount.toFixed(2)} a los datos de arriba
        </li>
        <li>Sube la captura del comprobante aquí abajo</li>
        <li>La tienda valida el pago. Tu clave se activa con el pago total validado.</li>
      </ol>

      <label className="block border border-dashed border-purple-400/40 rounded-xl p-5 text-center text-white/60 text-sm cursor-pointer hover:border-purple-400/70 transition-colors">
        <Camera className="h-6 w-6 mx-auto mb-1 text-purple-300" />
        {file ? file.name : "Subir captura del pago (JPG, PNG o WEBP, máx. 5 MB)"}
        <input
          type="file"
          accept={ALLOWED_TYPES.join(",")}
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
        />
      </label>

      {!trackingToken && (
        <label className="block text-white/70 text-sm">
          Últimos 4 dígitos del celular con el que hiciste el pedido
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={digits}
            onChange={(e) => setDigits(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="mt-1 w-full bg-black/20 border border-white/20 rounded-xl px-4 py-2 text-white tracking-widest"
          />
        </label>
      )}

      {uploadError && <p role="alert" className="text-red-400 text-sm">{uploadError}</p>}

      <button
        onClick={handleUpload}
        disabled={!ready || uploading}
        className="w-full flex items-center justify-center gap-2 bg-[#4C2FB5] text-white font-semibold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Send className="h-4 w-4" />
        {uploading ? "Enviando..." : "Enviar comprobante"}
      </button>
    </div>
  );
}
