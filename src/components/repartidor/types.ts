// Portal del repartidor (Módulo Repartidor, parte 1). Respuesta de GET /rep/:token en ms-ventas.
// Todo lo sensible ya llega filtrado del servidor: el DNI viene enmascarado y los montos solo
// aparecen si la tienda activó «Mostrar monto a cobrar». Un link anulado o vencido llega con
// active:false y sin pedidos.

export type RepartidorPaymentType = "PREPAID" | "COD" | "COD_ADVANCE";
export type RepartidorOrderStatus = "ASSIGNED" | "DELIVERED" | "FAILED";
export type RepartidorLinkStatus = "ACTIVE" | "CLOSED" | "CANCELLED" | "EXPIRED";
/** Motivos de «No pude entregar» (mismos valores que ms-ventas). */
export type RepartidorFailureReason = "NO_CONTESTA" | "DIRECCION_ERRADA" | "RECHAZO" | "REPROGRAMAR" | "OTRO";
/** Entrega validada: la tienda marcó la entrega como no conforme (el pedido vuelve a la ruta). No lo elige el repartidor. */
export type RepartidorOrderFailure = RepartidorFailureReason | "STORE_REJECTED";
/** Entrega validada: DOUBLE_CHECK = la tienda revisa cada entrega; DIRECT = queda entregada al instante. */
export type RepartidorReviewMode = "DIRECT" | "DOUBLE_CHECK";
export type RepartidorReviewStatus = "PENDING" | "APPROVED" | "REJECTED";

export type RepartidorPhotoState = "OK" | "PENDING" | "NONE";

/** Lo que el repartidor vio al revisar lo que entrega el cliente. */
export type RepartidorRevision = "bien" | "mal" | "no_tiene";

export interface RepartidorFalta {
  itemId: string;
  nombre: string;
  cantidad: number;
}

export interface RepartidorOrder {
  orderId: string;
  orderNumber: string;
  itemsSummary: string;
  /** FEAT-44: no es una venta, es un faltante, cambio o recojo de otro pedido (un ms-ventas anterior no lo manda). */
  cambio?: { tipo: "CAMBIO" | "FALTANTE" | "RECOJO" | "CANCELACION"; origen: string; entrega?: string[]; recoge?: string[] } | null;
  /** FEAT-44: hay algo que recibir del cliente antes de entregar. `devolver`: ya lo tiene y almacén todavía no lo recibe. */
  recojo?: {
    resultado: RepartidorRevision | null;
    foto: "OK" | "PENDING" | null;
    devolver: boolean;
    /** Solo en el celular: la revisión está guardada y todavía no llegó a la tienda. */
    porEnviar?: boolean;
    /** Solo en el celular: la foto está guardada y subiendo, o el servidor no la aceptó. */
    fotoSubiendo?: boolean;
    fotoError?: string;
  };
  /** FEAT-44: lo que el repartidor avisó que faltó; el cobro ya viene descontado. */
  faltante?: { faltan: RepartidorFalta[]; descontado: number | null };
  /** FEAT-44: lo que lleva el pedido (`valor` es de la línea entera). Solo viene si todavía puede avisar un faltante. */
  productos?: Array<RepartidorFalta & { valor: number | null; pack?: boolean }>;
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
  /** Solo en pedidos FAILED: motivo y nota que dejó el repartidor (o STORE_REJECTED si la tienda la rechazó). */
  failureReason: RepartidorOrderFailure | null;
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
  /** Distrito de la entrega (opcional: un ms-ventas anterior no lo manda). */
  district?: string | null;
  /** Segundo contacto: otra persona que puede recibir el pedido. */
  alsoReceives?: { name: string; dniMasked: string | null; phone: string | null } | null;
  /** Cobró menos que el saldo: pidió autorización o la tienda ya la dio por lo que falta. */
  shortCollection?: "REQUESTED" | "APPROVED" | null;
  /** Entrega validada (opcionales: un ms-ventas anterior no los manda). Referencia de la dirección, aparte. */
  reference?: string | null;
  /** Lo que el repartidor ya declaró (voucher o efectivo) y la tienda aún no valida; null si oculta montos. */
  pendingDriverAmount?: number | null;
  /** Revisión de la tienda tras «Entregado»; null = link sin revisión. */
  reviewStatus?: RepartidorReviewStatus | null;
  /** Motivo de la tienda al marcarla no conforme. */
  reviewReason?: string | null;
  /**
   * Foto de la entrega según la tienda. PENDING: todavía no llegó · NONE: el repartidor dijo por qué no pudo tomarla.
   * Un ms-ventas anterior manda solo el estado, como texto.
   */
  photo?: { state: RepartidorPhotoState; reason: string | null } | RepartidorPhotoState | null;
  /** Solo en el celular: la foto está guardada y subiendo. */
  photoWaiting?: boolean;
  /** Solo en el celular: el servidor no aceptó la foto; hay que tomar otra. */
  photoError?: string;
}

/** Medios de pago del negocio (Cotizaciones › Medios de pago y ficha de la empresa). Nunca se inventan. */
export interface RepartidorPayTo {
  destinations: Array<{
    id: string;
    method: "YAPE_QR" | "TRANSFERENCIA";
    label: string;
    holder: string;
    phone: string | null;
    bank: string | null;
    accountNumber: string | null;
    cci: string | null;
    qrUrl: string | null;
  }>;
  whatsapp: string | null;
  mercadoPago: boolean;
}

export type RepartidorDepositStatus = "PENDING" | "APPROVED" | "REJECTED";

/** Efectivo del link: cobrado, depositado a la tienda (con comprobante) y lo que falta. */
export interface RepartidorCashDeposit {
  cashExpected: number;
  deposited: number;
  approved: number;
  missing: number;
  deposits: Array<{
    id: string;
    amount: number;
    method: string;
    status: RepartidorDepositStatus;
    createdAt: string;
    reviewReason: string | null;
  }>;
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

export type RepartidorDeliveredVia = "CODE" | "OWNER_RELEASE" | "NO_CODE";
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
  /** false = la tienda no pide el código del cliente: se confirma con la foto. Ausente = se pide (como siempre). */
  requireDeliveryCode?: boolean;
  /** false = la tienda (o la guía) no pide la foto de la entrega: es opcional. Ausente = se pide (como siempre). */
  requirePhoto?: boolean;
  };
  totals: { orders: number; delivered: number };
  orders: RepartidorOrder[];
  /** Parte 5: cierre del día. Solo llega con el link ya cerrado o vencido; sin datos de clientes. */
  closing: RepartidorClosing | null;
  /** Entrega validada: null o ausente = link sin revisión (resto de empresas, sin cambios). */
  reviewMode?: RepartidorReviewMode | null;
  payTo?: RepartidorPayTo | null;
  cashDeposit?: RepartidorCashDeposit | null;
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
