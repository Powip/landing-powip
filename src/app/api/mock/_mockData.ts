import type {
  Agency,
  RecompraProduct,
  TrackingData,
  UpsellOffer,
} from "@/components/rastreo/types";

// Datos de ejemplo SOLO para previsualizar localmente la UI de
// /rastreo/:orderNumber sin backend real. El estado a mostrar se decide
// por el sufijo del orderNumber (ej. "DEMO-pagado" -> estado "pagado").
// Ver docs/hito1-backend-requirements.md — nada de esto es el contrato real.

const DEMO_STATES = [
  "deuda",
  "recojo",
  "yape",
  "pagado",
  "camino",
  "cobrado",
  "anulado",
] as const;

type DemoState = (typeof DEMO_STATES)[number];

function parseState(orderNumber: string): DemoState {
  const suffix = orderNumber.split("-").pop()?.toLowerCase();
  return (DEMO_STATES as readonly string[]).includes(suffix ?? "")
    ? (suffix as DemoState)
    : "deuda";
}

const TIMELINE_BASE = [
  { step: "recibido", label: "Pedido recibido" },
  { step: "preparacion", label: "En preparación" },
  { step: "recogido", label: "Recogido por Shalom" },
  { step: "transito", label: "En tránsito a Arequipa" },
  { step: "entregado", label: "Entregado" },
];

const DONE_UP_TO: Record<DemoState, number> = {
  deuda: 0,
  recojo: 1,
  yape: 0,
  pagado: 1,
  camino: 3,
  cobrado: 5,
  anulado: 0,
};

function buildTimeline(state: DemoState) {
  const done = DONE_UP_TO[state];
  return TIMELINE_BASE.map((t, i) => ({
    ...t,
    completed: i < done,
    current: i === done,
  }));
}

const STATUS_BY_STATE: Record<DemoState, string> = {
  deuda: "PENDIENTE",
  recojo: "PREPARADO",
  yape: "PENDIENTE",
  pagado: "PREPARADO",
  camino: "EN_ENVIO",
  cobrado: "ENTREGADO",
  anulado: "ANULADO",
};

export function buildMockTracking(orderNumber: string): TrackingData {
  const state = parseState(orderNumber);
  const grandTotal = 151;
  const pendingAmount = state === "deuda" || state === "yape" ? 121 : 0;
  const totalPaid = grandTotal - pendingAmount;
  const isPaid = pendingAmount <= 0;
  const hasShipping = state !== "deuda" && state !== "yape";

  return {
    orderNumber,
    status: STATUS_BY_STATE[state],
    deliveryType: "AGENCIA",
    createdAt: new Date().toISOString(),
    customer: {
      fullName: "Joel García",
      district: "Cercado",
      city: "Arequipa",
      province: "Arequipa",
    },
    items: [
      {
        productName: "Pantalón Pilar",
        quantity: 1,
        unitPrice: 99,
        subtotal: 99,
        attributes: { Talla: "M" },
      },
      { productName: "Envío Shalom", quantity: 1, unitPrice: 52, subtotal: 52 },
    ],
    totals: { grandTotal, totalPaid, pendingAmount },
    timeline: buildTimeline(state),
    courier: "Shalom",
    businessName: "Jook Business",
    businessPhone: "+51 987 654 321",
    shippingInfo: hasShipping
      ? {
          shippingKey: "7284",
          shippingCode: "SHL-9834",
          shalomDestinationAgency: "Agencia Shalom Cercado · Av. Ejército 210, Arequipa",
          externalTrackingNumber: "GE-202609-01647",
          trackingUrl: "https://www.shalom.pe/rastreo/GE-202609-01647",
        }
      : null,
    paymentStatus: state === "yape" ? "yape_revision" : isPaid ? "pagado" : "pendiente",
    paymentMethod: isPaid ? "mp" : undefined,
    deliveryCode: isPaid
      ? { code: "7284", status: state === "cobrado" ? "validado" : "activo", expiresAt: null }
      : null,
    deliveryChoice: {
      mode: "agencia",
      agencyId: state === "recojo" ? null : "shl-cercado",
      confirmed: state !== "recojo",
    },
    paymentDestinations: [
      { id: "mock-yape", method: "YAPE_QR", label: "Yape", holder: "Tienda demo", phone: "987654321" },
    ],
  };
}

export const MOCK_AGENCIES: Agency[] = [
  { id: "shl-cercado", nombre: "Agencia Cercado", direccion: "Av. Ejército 210", horario: "Lun-Sáb 9am-7pm", distanciaKm: 1.2 },
  { id: "shl-cayma", nombre: "Agencia Cayma", direccion: "Av. Cayma 455", horario: "Lun-Sáb 9am-6pm", distanciaKm: 3.4 },
  { id: "shl-jlbyr", nombre: "Agencia JLByR", direccion: "Av. Dolores 120", horario: "Lun-Sáb 9am-7pm", distanciaKm: 5.1 },
];

export const MOCK_UPSELL_OFFERS: UpsellOffer[] = [
  {
    id: "centella",
    name: "Crema Hidratante Centella",
    description: "Centella asiática · 50 ml",
    badge: "-15%",
    originalPrice: 84.5,
    upsellPrice: 71.8,
    showWhen: "ambos",
  },
  {
    id: "aclari",
    name: "Crema Despigmentante ACLARI",
    description: "Aclara manchas · uso nocturno",
    badge: "Envío gratis",
    originalPrice: 85,
    upsellPrice: 72.25,
    showWhen: "ambos",
  },
];

export const MOCK_RECOMPRA_PRODUCTS: RecompraProduct[] = [
  { id: "pilar", name: "Pantalón Pilar", description: "Talla M", price: 99 },
  { id: "centella", name: "Crema Hidratante Centella", description: "50 ml", price: 71.8, badge: "-15%" },
  { id: "aclari", name: "Crema Despigmentante ACLARI", description: "Uso nocturno", price: 72.25, badge: "Envío gratis" },
];

// Sufijo de estado fuera (ej. "DEMO-deuda" -> "DEMO"), para simular a qué
// nueva URL "redirige" Mercado Pago tras un pago en el mock.
export function stripStateSuffix(orderNumber: string): string {
  const parts = orderNumber.split("-");
  if (parts.length > 1 && (DEMO_STATES as readonly string[]).includes(parts[parts.length - 1].toLowerCase())) {
    parts.pop();
  }
  return parts.join("-") || "DEMO";
}
