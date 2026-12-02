// Portal del repartidor (Módulo Repartidor, parte 1). Respuesta de GET /rep/:token en ms-ventas.
// Todo lo sensible ya llega filtrado del servidor: el DNI viene enmascarado y los montos solo
// aparecen si la tienda activó «Mostrar monto a cobrar». Un link anulado o vencido llega con
// active:false y sin pedidos.

export type RepartidorPaymentType = "PREPAID" | "COD" | "COD_ADVANCE";
export type RepartidorOrderStatus = "ASSIGNED" | "DELIVERED" | "FAILED";
export type RepartidorLinkStatus = "ACTIVE" | "CLOSED" | "CANCELLED" | "EXPIRED";

export interface RepartidorOrder {
  orderId: string;
  orderNumber: string;
  itemsSummary: string;
  customerName: string;
  dniMasked: string | null;
  phone: string | null;
  address: string;
  note: string | null;
  mapsUrl: string | null;
  paymentType: RepartidorPaymentType;
  advancePaid: number | null;
  amountToCollect: number | null;
  status: RepartidorOrderStatus;
  cancelled: boolean;
}

export interface RepartidorLink {
  label: string;
  businessName: string | null;
  driverName: string;
  courierName: string;
  active: boolean;
  status: RepartidorLinkStatus;
  expiresAt: string;
  locked: boolean;
  config: {
    showCollectAmount: boolean;
    allowVoucher: boolean;
    allowCash: boolean;
    requireDeliveryPhoto: boolean;
  };
  totals: { orders: number; delivered: number };
  orders: RepartidorOrder[];
}
