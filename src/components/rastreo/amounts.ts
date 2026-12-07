import type { TrackingData } from "./types";

const cents = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) : 0;

/** Pagos en revisión y deuda que se le muestra al cliente. No cambia lo que autoriza la clave (pendingAmount). */
export function reviewAmounts(data: TrackingData): { inReview: number; due: number } {
  const pending = Math.max(cents(data.totals.pendingAmount), 0);
  const inReview = Math.min(Math.max(cents(data.totals.inReview), 0), pending);
  return { inReview: inReview / 100, due: (pending - inReview) / 100 };
}

/** Desglose del total cuando hay envío: Productos + Envío ± diferencia = Total del pedido. */
export function totalBreakdown(data: TrackingData): { label: string; amount: number }[] {
  const shipping = cents(data.totals.shippingTotal);
  if (shipping <= 0) return [];
  const products = data.items.reduce((sum, item) => sum + cents(item.subtotal), 0);
  const rest = cents(data.totals.grandTotal) - products - shipping;
  const rows = [
    { label: "Productos", amount: products / 100 },
    { label: "Envío", amount: shipping / 100 },
  ];
  if (rest !== 0) rows.push({ label: rest < 0 ? "Descuento" : "Impuestos y otros", amount: rest / 100 });
  return rows;
}
