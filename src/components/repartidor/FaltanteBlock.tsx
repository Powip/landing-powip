"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { money } from "./format";
import type { RepartidorOrder } from "./types";

type Outcome = { ok: true } | { ok: false; message: string };
type Items = Array<{ itemId: string; cantidad: number }>;

const cents = (value: number) => Math.round(value * 100);

/** Lo que se cobraría sin esos productos: el adelanto cubre primero lo que el cliente recibe. null = la tienda oculta los montos. */
export function collectWithout(order: RepartidorOrder, missing: Record<string, number>): number | null {
  if (order.uncoveredAmount === null) return null;
  const already = order.faltante ? order.faltante.descontado : 0;
  if (already === null) return null;
  let value = 0;
  for (const product of order.productos ?? []) {
    const quantity = missing[product.itemId] ?? 0;
    if (!quantity) continue;
    if (product.valor === null) return null;
    value += Math.round((cents(product.valor) * quantity) / product.cantidad);
  }
  return Math.max(0, cents(order.uncoveredAmount) + cents(already) - value) / 100;
}

// FEAT-44 (§6): el repartidor dice qué falta y el cobro baja solo. Qué se hace con lo que falta lo decide la tienda.
export default function FaltanteBlock({ order, onSubmit }: { order: RepartidorOrder; onSubmit: (items: Items) => Promise<Outcome> }) {
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const products = order.productos ?? [];
  const reported = order.faltante?.faltan ?? [];
  if (order.status === "DELIVERED" || (products.length === 0 && reported.length === 0)) return null;

  const units = products.reduce((total, product) => total + product.cantidad, 0);
  const marked = Object.values(missing).reduce((total, quantity) => total + quantity, 0);
  const amount = collectWithout(order, missing);

  async function send(items: Items) {
    setBusy(true);
    setError(null);
    const result = await onSubmit(items);
    setBusy(false);
    if (result.ok) setOpen(false);
    else setError(result.message);
  }
  const start = () => {
    setMissing(Object.fromEntries(reported.map((item) => [item.itemId, item.cantidad])));
    setError(null);
    setOpen(true);
  };
  const alert = error && <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>;

  if (!open) {
    if (reported.length === 0)
      return (
        <p className="text-center">
          <button type="button" onClick={start} className="text-sm font-semibold text-[#4C2FB5] underline">
            Falta un producto
          </button>
        </p>
      );
    return (
      <section data-testid="rep-faltante" className="rounded-xl border border-[#1f4fc7]/30 bg-white p-4">
        <p className="text-sm font-semibold text-[#1F2937]">Falta: {reported.map((item) => `${item.cantidad}x ${item.nombre}`).join(", ")}</p>
        <p className="mt-1 text-xs text-[#6B7280]">
          {order.faltante?.descontado ? `El cobro bajó ${money(order.faltante.descontado)}. ` : ""}La tienda llamará al cliente para resolverlo.
        </p>
        {products.length > 0 && (
          <div className="mt-2 flex gap-4 text-xs font-semibold text-[#4C2FB5]">
            <button type="button" onClick={start} disabled={busy} className="underline">Cambiar lo que falta</button>
            <button type="button" onClick={() => void send([])} disabled={busy} className="underline">No faltaba nada</button>
          </div>
        )}
        {alert}
      </section>
    );
  }

  const button = "flex w-full items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold disabled:opacity-40";
  return (
    <section data-testid="rep-faltante-marcar" className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="font-semibold text-[#1F2937]">¿Qué falta?</p>
      <p className="text-xs text-[#6B7280]">Marca lo que no está. El cobro se ajusta solo.</p>
      {products.map((product) => {
        const quantity = missing[product.itemId] ?? 0;
        const set = (value: number) => setMissing((current) => ({ ...current, [product.itemId]: value }));
        return (
          <div key={product.itemId} className="mt-2 flex items-start gap-2 text-sm text-[#1F2937]">
            <label className="flex min-w-0 flex-1 items-start gap-2">
              <input
                type="checkbox"
                checked={quantity > 0}
                disabled={busy || product.pack}
                onChange={(event) => set(event.target.checked ? product.cantidad : 0)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-[#4C2FB5]"
              />
              <span>
                {product.cantidad}x {product.nombre}
                {product.valor !== null ? ` · ${money(product.valor)}` : ""}
                {product.pack && <span className="block text-xs text-[#6B7280]">Es un pack: si falta algo, llama a la tienda.</span>}
              </span>
            </label>
            {quantity > 0 && product.cantidad > 1 && (
              <select
                aria-label={`Cuántos faltan de ${product.nombre}`}
                value={quantity}
                disabled={busy}
                onChange={(event) => set(Number(event.target.value))}
                className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-sm"
              >
                {Array.from({ length: product.cantidad }, (_, index) => (
                  <option key={index + 1} value={index + 1}>{index + 1 === 1 ? "Falta 1" : `Faltan ${index + 1}`}</option>
                ))}
              </select>
            )}
          </div>
        );
      })}
      {marked === units && <p className="mt-2 text-xs font-semibold text-red-700">Si falta todo, usa «No pude entregar».</p>}
      <button
        type="button"
        disabled={busy || marked === 0 || marked === units}
        onClick={() => void send(Object.entries(missing).filter(([, cantidad]) => cantidad > 0).map(([itemId, cantidad]) => ({ itemId, cantidad })))}
        className={`${button} mt-3 bg-[#4C2FB5] text-white`}
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {marked === 0 ? "Marca lo que falta" : amount === null ? "Confirmar lo que falta" : `Confirmar: cobrar ${money(amount)}`}
      </button>
      <button type="button" onClick={() => setOpen(false)} disabled={busy} className={`${button} mt-2 border border-gray-300 bg-white text-[#1F2937]`}>
        Cancelar
      </button>
      {alert}
    </section>
  );
}
