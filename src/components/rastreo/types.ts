import type { TrackingBrand } from "./brand";

export interface TrackingItem {
  productName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  /** Descuento ya restado en subtotal; solo si hay. */
  discount?: number;
  attributes?: Record<string, unknown>;
}

export interface TrackingTimeline {
  step: string;
  label: string;
  /** Dato extra del paso (p. ej. agencia de destino en «En destino»). */
  detail?: string | null;
  completed: boolean;
  current: boolean;
}

export interface TrackingData {
  orderNumber: string;
  status: string;
  deliveryType: string;
  createdAt: string;
  customer: {
    fullName: string;
    district?: string;
    city?: string;
    province?: string;
  };
  items: TrackingItem[];
  customerNotes?: string | null;
  totals: {
    grandTotal: number;
    totalPaid: number;
    pendingAmount: number;
    /** Pagos registrados que la tienda aún no valida (parte de pendingAmount). */
    inReview?: number;
    /** Envío incluido en grandTotal. */
    shippingTotal?: number;
  };
  timeline: TrackingTimeline[];
  shipping?: {
    courierName?: string | null;
    trackingNumber?: string | null;
    pickupKey?: string | null;
  };
  courier?: string | null;
  businessName?: string;
  businessPhone?: string | null;
  /** Aspecto de la empresa (logo, colores, nombre). null o ausente = rastreo de Powip. */
  brand?: TrackingBrand | null;
  // Only the backend can confirm that this order has a working payment flow.
  // Older responses omit this field and must not offer an unimplemented checkout.
  paymentCapabilities?: {
    mercadoPago?: boolean;
    // Aún no existe en el backend: sin este aviso la página no consulta las rutas de recompra.
    recompra?: boolean;
  } | null;
  // Monto pagado con Mercado Pago que la tienda aún no valida (no cuenta como pagado).
  mercadoPagoInReview?: number | null;
  /**
   * Entrega validada: solo llega si el pedido va en un link de repartidor con revisión de la tienda.
   * available = se puede confirmar «Recibí»; confirmedAt = el cliente ya lo confirmó.
   */
  receiptConfirmation?: { available: boolean; confirmedAt: string | null } | null;
  shippingInfo?: {
    shippingKey?: string | null;
    /** true = pedido pagado con clave oculta porque el link no trae token; se libera con los últimos 4 dígitos del celular. */
    shippingKeyLocked?: boolean;
    shippingCode?: string | null;
    shalomDestinationAgency?: string | null;
    /** Agencia de retiro de otros couriers (p. ej. Olva); Shalom usa shalomDestinationAgency. */
    shippingOffice?: string | null;
    externalTrackingNumber?: string | null;
    trackingUrl?: string | null;
    /** Último estado de la guía en Shalom (lo actualiza ms-integrations). */
    shalomStatus?: string | null;
    shalomStatusLabel?: string | null;
    /** ISO: cuándo Powip detectó ese estado. */
    shalomStatusAt?: string | null;
  } | null;
  // Campos del Hito 1 que el backend todavía no expone — opcionales para
  // no romper nada mientras se confirma el contrato real. Ver
  // docs/hito1-backend-requirements.md.
  paymentStatus?:
    | "pendiente"
    | "parcial"
    | "yape_revision"
    | "pagado"
    | "devuelto"
    | "en_disputa";
  paymentMethod?: "mp" | "yape_mp" | "yape_directo" | "transferencia";
  deliveryCode?: {
    code: string;
    status: "activo" | "validado" | "expirado";
    expiresAt?: string | null;
  } | null;
  /** El pedido tiene código de entrega de Powip activo (llega aunque falte la llave `k`; el código no). */
  hasDeliveryCode?: boolean;
  deliveryChoice?: {
    mode: "agencia" | "domicilio";
    agencyId?: string | null;
    confirmed: boolean;
  } | null;
  // Yape o cuentas activas de la tienda (misma configuración que cotizaciones). Solo llega con saldo por pagar.
  paymentDestinations?: PaymentDestination[];
}

export interface PaymentDestination {
  id: string;
  method: "YAPE_QR" | "TRANSFERENCIA";
  label: string;
  holder: string;
  phone?: string;
  bank?: string;
  accountNumber?: string;
  cci?: string;
  qrUrl?: string;
  instructions?: string;
}

export interface Agency {
  id: string;
  nombre: string;
  direccion: string;
  horario?: string;
  distanciaKm?: number;
}

export interface UpsellOffer {
  id: string;
  name: string;
  description?: string;
  badge?: string;
  originalPrice: number;
  upsellPrice: number;
  showWhen: "antes" | "despues" | "ambos";
}

export interface RecompraProduct {
  id: string;
  name: string;
  description?: string;
  price: number;
  badge?: string;
}
