// Portal del repartidor (Módulo Repartidor, parte 1). Respuesta de GET /rep/:token en ms-ventas.
// Todo lo sensible ya llega filtrado del servidor: el DNI viene enmascarado y los montos solo
// aparecen si la tienda activó «Mostrar monto a cobrar». Un link anulado o vencido llega con
// active:false y sin pedidos.

export type RepartidorPaymentType = "PREPAID" | "COD" | "COD_ADVANCE";
export type RepartidorOrderStatus = "ASSIGNED" | "DELIVERED" | "FAILED";
export type RepartidorLinkStatus = "ACTIVE" | "CLOSED" | "CANCELLED" | "EXPIRED";
/** Motivos de «No pude entregar» (mismos valores que ms-ventas). */
export type RepartidorFailureReason = "NO_CONTESTA" | "DIRECCION_ERRADA" | "RECHAZO" | "REPROGRAMAR" | "OTRO";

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
  /** Solo en pedidos FAILED: motivo y nota que dejó el repartidor. */
  failureReason: RepartidorFailureReason | null;
  failureNote: string | null;
  /** Código de entrega del pedido (parte 3). Nunca trae el código: solo su estado. */
  code: RepartidorCodeState;
  /** Cómo se confirmó la entrega: con el código del cliente o liberada por la tienda. */
  deliveredVia: RepartidorDeliveredVia | null;
  /** Solo en el celular: la acción está en cola porque no había señal. */
  pendingSync?: boolean;
  /** Parte 4: falta cobrar (efectivo o voucher) antes de confirmar la entrega. */
  needsCollection: boolean;
  /** Saldo que el repartidor aún no cubrió; null si la tienda oculta los montos. */
  uncoveredAmount: number | null;
  /** Cobros que el repartidor registró desde el link y su validación en Finanzas. */
  driverPayments: RepartidorDriverPayment[];
}

export type RepartidorCollectKind = "VOUCHER" | "CASH";
export type RepartidorVoucherMethod = "YAPE" | "PLIN" | "TRANSFERENCIA";

export interface RepartidorDriverPayment {
  kind: RepartidorCollectKind;
  method: string;
  /** null si la tienda oculta los montos. */
  amount: number | null;
  /** QUEUED: solo en el celular, guardado sin señal. */
  status: "PENDING" | "PAID" | "REJECTED" | "QUEUED";
}

export type RepartidorDeliveredVia = "CODE" | "OWNER_RELEASE";
export type RepartidorReleaseStatus = "NONE" | "REQUESTED" | "APPROVED" | "REJECTED";

export interface RepartidorCodeState {
  /** ready: se puede validar · locked: 5 errores · missing: sin código · void: anulado · used: ya validado. */
  state: "ready" | "locked" | "missing" | "void" | "used";
  /** Pedido de «entregar sin código»: APPROVED = la tienda liberó la entrega. */
  releaseStatus: RepartidorReleaseStatus;
  attemptsLeft: number;
}

/** Respuesta de validar o de entregar liberado. */
export interface RepartidorDelivered {
  orderId: string;
  status: "DELIVERED";
  deliveredVia: RepartidorDeliveredVia;
  deliveredAt: string;
  alreadyDelivered: boolean;
  message: string;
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
  /** Parte 5: cierre del día. Solo llega con el link ya cerrado o vencido; sin datos de clientes. */
  closing: RepartidorClosing | null;
}

export type RepartidorClosedBy = "DRIVER" | "USER" | "SYSTEM";

export interface RepartidorClosing {
  /** DRIVER: lo cerró el repartidor · USER: la tienda · SYSTEM: venció el link. */
  closedBy: RepartidorClosedBy;
  closedAt: string;
  delivered: number;
  failed: number;
  /** Pedidos que vuelven sin entregar a la tienda. */
  pending: number;
  /** null si la tienda oculta los montos. */
  cashExpected: number | null;
  cashDeclared: number | null;
}

/** Lo que el repartidor manda al cerrar el día. */
export interface RepartidorCloseInput {
  /** Efectivo que entrega a la tienda; null si no cobró en efectivo. */
  cashDeclared: number | null;
  note: string | null;
  /** Confirma que los pedidos sin entregar vuelven con él. */
  confirmPending: boolean;
}
