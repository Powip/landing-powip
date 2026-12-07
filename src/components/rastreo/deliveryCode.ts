import type { TrackingData } from "./types";

export function hasConfirmedFullPayment(data: TrackingData): boolean {
  const pendingAmount = data.totals?.pendingAmount;
  return typeof pendingAmount === "number" &&
    Number.isFinite(pendingAmount) && pendingAmount === 0;
}

export function shouldStopTrackingPolling(data: TrackingData): boolean {
  return data.status === "ANULADO" ||
    (data.status === "ENTREGADO" && hasConfirmedFullPayment(data));
}

/**
 * Clave de la agencia (shippingKey). Shipping progress does not authorize revealing it:
 * only the backend's valid balance can establish that the order is paid.
 * El código de entrega de Powip va aparte: ver getPrivateDeliveryCode.
 */
export function getVisibleDeliveryCode(data: TrackingData): string | null {
  // The API clamps a settled balance to zero. A negative/missing/invalid
  // balance is not authoritative proof of payment and must fail closed.
  if (data.status === "ANULADO" || !hasConfirmedFullPayment(data)) {
    return null;
  }

  const shippingKey = data.shippingInfo?.shippingKey;
  return typeof shippingKey === "string" && shippingKey.trim().length > 0
    ? shippingKey
    : null;
}

export interface PrivateDeliveryCode {
  code: string;
  used: boolean;
  /** Saldo que el cliente paga al recibir; null si está pagado o el saldo no es confiable. */
  payOnDelivery: number | null;
}

/**
 * Código de entrega de Powip (Módulo Repartidor, parte 3). El servidor solo lo manda cuando el link trae la llave
 * privada `k` del cliente, así que se muestra aunque haya saldo: en COD se avisa cuánto pagar al recibir.
 * Un pedido anulado nunca lo muestra.
 */
export function getPrivateDeliveryCode(data: TrackingData): PrivateDeliveryCode | null {
  if (data.status === "ANULADO") return null;
  const code = data.deliveryCode?.code;
  if (typeof code !== "string" || !/^\d{4}$/.test(code.trim())) return null;
  const pending = data.totals?.pendingAmount;
  const payOnDelivery = typeof pending === "number" && Number.isFinite(pending) && pending > 0 ? pending : null;
  return { code: code.trim(), used: data.deliveryCode?.status === "validado", payOnDelivery };
}

/** Sin la llave privada: el pedido tiene código, pero solo se ve desde el link enviado por WhatsApp. */
export function shouldHintPrivateCode(data: TrackingData): boolean {
  return data.status !== "ANULADO" && data.status !== "ENTREGADO" &&
    data.hasDeliveryCode === true && !getPrivateDeliveryCode(data);
}
