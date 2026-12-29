"use client";

import { useState } from "react";
import { CheckCircle2, CloudUpload, Loader2, XCircle } from "lucide-react";
import PhotoPicker from "./PhotoPicker";
import type { RepartidorOrder, RepartidorRevision } from "./types";
import type { ActionResult } from "./useRepPortal";

/** Hay algo que recibir del cliente y todavía no está aprobado: no se cobra ni se entrega. */
export function needsReview(order: RepartidorOrder): boolean {
  return Boolean(order.recojo) && order.recojo?.resultado !== "bien";
}

/** Falta la foto de lo que entregó el cliente: mientras tanto no se cierra el día. */
export function reviewPhotoMissing(order: RepartidorOrder): boolean {
  return Boolean(order.recojo) && (Boolean(order.recojo?.fotoSubiendo) || order.recojo?.foto === "PENDING");
}

const MAIN = "flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold disabled:opacity-40";

interface RecojoPhotoProps {
  order: RepartidorOrder;
  onAdd: (photo: Blob) => Promise<void>;
  onRetry: () => void;
  withLocation?: boolean;
}

/** La foto de una revisión ya registrada: sube sola; si se perdió o no la aceptaron, se toma otra acá. */
export function RecojoPhoto({ order, onAdd, onRetry, withLocation = false }: RecojoPhotoProps) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  if (!reviewPhotoMissing(order)) return null;
  if (order.recojo?.fotoSubiendo) {
    return (
      <div data-testid="rep-recojo-foto-subiendo" className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
        <CloudUpload className="h-4 w-4 shrink-0" />
        <span className="flex-1">La foto del producto se está subiendo. No cierres el link.</span>
        <button type="button" onClick={onRetry} className="shrink-0 underline">
          Reintentar ahora
        </button>
      </div>
    );
  }
  return (
    <div data-testid="rep-recojo-foto-falta" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
      <p className="mb-2 text-xs font-semibold text-amber-900">
        {order.recojo?.fotoError ? `La foto no se guardó: ${order.recojo.fotoError}` : "Falta la foto del producto que recibiste."}
      </p>
      <PhotoPicker photo={photo} onChange={setPhoto} title="Foto del producto" kind="recojo" orderId={order.orderId} testId="recojo-tarde" disabled={busy} withLocation={withLocation} />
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
          className={`${MAIN} bg-[#4C2FB5] text-white`}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Subir foto
        </button>
      )}
    </div>
  );
}

interface RecojoBlockProps {
  order: RepartidorOrder;
  onReview: (resultado: RepartidorRevision, photo: Blob | null) => Promise<ActionResult>;
  onAddPhoto: (photo: Blob) => Promise<void>;
  onRetryPhotos: () => void;
  withLocation?: boolean;
}

// FEAT-44 (§6): primero recibe y revisa, después cobra y entrega. La foto es obligatoria, también para rechazar.
export default function RecojoBlock({ order, onReview, onAddPhoto, onRetryPhotos, withLocation = false }: RecojoBlockProps) {
  const [isProduct, setIsProduct] = useState(false);
  const [asDelivered, setAsDelivered] = useState(false);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [busy, setBusy] = useState<RepartidorRevision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const { recojo } = order;
  if (!recojo) return null;

  const what = order.cambio?.recoge ?? [];
  const leaves = (order.cambio?.entrega ?? []).length > 0;

  async function send(resultado: RepartidorRevision) {
    setBusy(resultado);
    setError(null);
    const result = await onReview(resultado, resultado === "no_tiene" ? null : photo);
    setBusy(null);
    if (result.kind === "rejected") return setError(result.message);
    setAgain(false);
    setPhoto(null);
    setIsProduct(false);
    setAsDelivered(false);
  }

  if (recojo.resultado && !again) {
    const ok = recojo.resultado === "bien";
    const title = ok ? "Producto recibido" : recojo.resultado === "mal" ? "No está como se entregó" : "El cliente no lo tiene";
    return (
      <section data-testid="rep-recojo-hecho" className={`rounded-xl border p-4 ${ok ? "border-green-200 bg-green-50" : "border-red-200 bg-red-50"}`}>
        <p className={`flex items-center gap-2 text-sm font-semibold ${ok ? "text-green-800" : "text-red-800"}`}>
          {ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
          {title}
        </p>
        {what.length > 0 && <p className="mt-1 text-xs text-[#1F2937]">{what.join(", ")}</p>}
        <p className="mt-1 text-xs text-[#6B7280]">
          {ok
            ? "Llévalo contigo: al terminar la ruta lo devuelves a almacén."
            : `No recibas ${leaves ? "ni dejes " : ""}nada. La tienda decide si se reprograma o se cierra.`}
        </p>
        <RecojoPhoto order={order} onAdd={onAddPhoto} onRetry={onRetryPhotos} withLocation={withLocation} />
        {order.status !== "DELIVERED" && (
          <button type="button" onClick={() => setAgain(true)} className="mt-2 text-xs font-semibold text-[#4C2FB5] underline">
            Volver a revisar
          </button>
        )}
      </section>
    );
  }

  const check = (checked: boolean, onChange: (value: boolean) => void, label: string) => (
    <label className="mt-2 flex items-start gap-2 text-sm text-[#1F2937]">
      <input type="checkbox" checked={checked} disabled={busy !== null} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#4C2FB5]" />
      <span>{label}</span>
    </label>
  );
  const spin = (resultado: RepartidorRevision) => busy === resultado && <Loader2 className="h-4 w-4 animate-spin" />;

  return (
    <section data-testid="rep-recojo" className="rounded-xl border border-[#7a1fb5]/30 bg-white p-4">
      <p className="font-heading text-lg font-bold text-[#1F2937]">1. Recibe primero</p>
      {what.map((line) => (
        <p key={line} className="mt-1 text-sm font-semibold text-[#1F2937]">{line}</p>
      ))}
      {check(isProduct, setIsProduct, "Es ese producto y esa talla")}
      {check(asDelivered, setAsDelivered, "Está tal como se entregó: sin uso, con etiqueta y empaque")}
      <div className="mt-3">
        <PhotoPicker photo={photo} onChange={setPhoto} title="Foto del producto (obligatoria)" kind="recojo" orderId={order.orderId} testId="recojo-foto" disabled={busy !== null} withLocation={withLocation} />
      </div>
      <button type="button" onClick={() => void send("bien")} disabled={busy !== null || !photo || !isProduct || !asDelivered} className={`${MAIN} bg-[#4C2FB5] text-white`}>
        {spin("bien")}
        Recibí el producto
      </button>
      <p className="my-2 text-xs text-[#6B7280]">Si no pasa la revisión, no lo recibas{leaves ? " ni dejes el nuevo" : ""}.</p>
      <button type="button" onClick={() => void send("mal")} disabled={busy !== null || !photo} className={`${MAIN} border border-red-300 bg-white text-red-700`}>
        {spin("mal")}
        No está como se entregó
      </button>
      <button type="button" onClick={() => void send("no_tiene")} disabled={busy !== null} className={`${MAIN} mt-2 border border-gray-300 bg-white text-[#1F2937]`}>
        {spin("no_tiene")}
        El cliente no lo tiene
      </button>
      {again && (
        <button type="button" onClick={() => setAgain(false)} disabled={busy !== null} className="mt-3 w-full text-center text-xs font-semibold text-[#6B7280] underline">
          Dejarlo como estaba
        </button>
      )}
      {error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
    </section>
  );
}
