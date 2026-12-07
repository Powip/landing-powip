import type { RepartidorFailureReason, RepartidorLinkStatus, RepartidorOrderFailure, RepartidorPaymentType } from "./types";

const LIMA = "America/Lima";

export function money(value: number): string {
  return `S/ ${value.toFixed(2)}`;
}

export const PAYMENT_CHIP: Record<RepartidorPaymentType, { label: string; className: string }> = {
  PREPAID: { label: "Pagado", className: "bg-[#C0DDDE] text-[#027778]" },
  COD_ADVANCE: { label: "COD + Adelanto", className: "bg-amber-100 text-amber-800" },
  COD: { label: "Contra entrega", className: "bg-[#EDE9FA] text-[#4C2FB5]" },
};

/** «Hoy 02 dic» en hora de Lima. */
export function todayLabel(now = new Date()): string {
  return `Hoy ${now.toLocaleDateString("es-PE", { timeZone: LIMA, day: "2-digit", month: "short" }).replace(".", "")}`;
}

/** Texto de vigencia: «Vence hoy a las 23:59» o «Vence el 03 dic a las 18:30». */
export function expiryLabel(expiresAt: string, now = new Date()): string {
  const end = new Date(expiresAt);
  const day = (date: Date) => date.toLocaleDateString("es-PE", { timeZone: LIMA });
  const time = end.toLocaleTimeString("es-PE", { timeZone: LIMA, hour: "2-digit", minute: "2-digit", hour12: false });
  if (day(end) === day(now)) return `Vence hoy a las ${time}`;
  const date = end.toLocaleDateString("es-PE", { timeZone: LIMA, day: "2-digit", month: "short" }).replace(".", "");
  return `Vence el ${date} a las ${time}`;
}

export const UNAVAILABLE_REASON: Record<Exclude<RepartidorLinkStatus, "ACTIVE">, string> = {
  CANCELLED: "La tienda anuló este link. Pídele uno nuevo si aún tienes pedidos por entregar.",
  EXPIRED: "Este link ya venció. Pídele a la tienda uno nuevo si aún tienes pedidos por entregar.",
  CLOSED: "Este link ya se cerró. Todos sus pedidos fueron atendidos.",
};

export function whatsappHref(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.length === 9 ? `51${digits}` : digits}`;
}

export const FAILURE_REASONS: Array<{ value: RepartidorFailureReason; label: string }> = [
  { value: "NO_CONTESTA", label: "No contesta" },
  { value: "DIRECCION_ERRADA", label: "Dirección errada" },
  { value: "RECHAZO", label: "Rechazó el pedido" },
  { value: "REPROGRAMAR", label: "Pidió reprogramar" },
  { value: "OTRO", label: "Otro motivo" },
];

export function failureReasonLabel(reason: RepartidorOrderFailure | null): string {
  // Entrega validada: la tienda revisó la entrega y no la dio por buena; el pedido vuelve a la ruta.
  if (reason === "STORE_REJECTED") return "La tienda marcó la entrega como no conforme";
  return FAILURE_REASONS.find((item) => item.value === reason)?.label ?? "Sin motivo";
}

/** Entrega validada: Google Maps con la dirección escrita, cuando el pedido no trae link ni coordenadas. */
export function mapsSearchHref(address: string): string | null {
  const query = address.trim();
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null;
}

/** «14:32» en hora de Lima. */
export function timeLabel(value: string | number | Date): string {
  return new Date(value).toLocaleTimeString("es-PE", { timeZone: LIMA, hour: "2-digit", minute: "2-digit", hour12: false });
}
