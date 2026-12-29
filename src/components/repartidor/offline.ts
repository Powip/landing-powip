import type { RepartidorFailureReason, RepartidorLink, RepartidorOrder, RepartidorRevision, RepartidorVoucherMethod } from "./types";

// Portal del repartidor sin señal (parte 2). La última lista buena queda en localStorage para mostrarla con
// «Sin conexión · datos de las HH:MM». Las acciones que no se pudieron enviar quedan en cola con su
// Idempotency-Key: al reintentar, el servidor reconoce la llave y no repite el cambio.

/** Mínimo de Storage que usamos (localStorage en el navegador, un Map en los tests). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CachedLink {
  data: RepartidorLink;
  savedAt: string;
}

export interface QueuedFailed {
  type: "FAILED";
  key: string;
  orderId: string;
  orderNumber: string;
  reason: RepartidorFailureReason;
  note: string | null;
  /** Foto ya comprimida, como data URL. */
  photo: string | null;
  /** Entrega validada: hora y ubicación de la foto (`photoMetaFields`). */
  meta?: Record<string, string>;
  /** La foto está en `photoStore` con la llave de la acción (no ocupa localStorage). */
  photoStored?: boolean;
  createdAt: string;
}

/** Parte 4: cobro registrado sin señal (diseño, sección 10: «tomar foto del voucher y validar luego»). */
export interface QueuedCollect {
  type: "VOUCHER" | "CASH";
  key: string;
  orderId: string;
  orderNumber: string;
  /** Solo en VOUCHER. */
  method: RepartidorVoucherMethod | null;
  /** null: el servidor toma el saldo sin cubrir. */
  amount: number | null;
  /** Foto del voucher, como data URL. Sin ella el servidor rechaza el voucher y se avisa. */
  photo: string | null;
  /** Entrega validada: hora y ubicación de la foto (`photoMetaFields`). */
  meta?: Record<string, string>;
  /** La foto está en `photoStore` con la llave de la acción (no ocupa localStorage). */
  photoStored?: boolean;
  createdAt: string;
}

/** FEAT-44: revisión de lo que entrega el cliente. La foto sube aparte (`photoPending`), salvo que el celular no la guarde. */
export interface QueuedReview {
  type: "REVISION";
  key: string;
  orderId: string;
  orderNumber: string;
  resultado: RepartidorRevision;
  /** La foto quedó en `photoStore` como «recojo» y sube después de la revisión. */
  photoPending: boolean;
  photo: string | null;
  meta?: Record<string, string>;
  photoStored?: boolean;
  createdAt: string;
}

export type QueuedAction = QueuedFailed | QueuedCollect | QueuedReview;

const cacheKey = (token: string) => `powip-rep:${token}:link`;
const queueKey = (token: string) => `powip-rep:${token}:queue`;

function readJson<T>(store: KeyValueStore, key: string): T | null {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function readCachedLink(store: KeyValueStore, token: string): CachedLink | null {
  const cached = readJson<CachedLink>(store, cacheKey(token));
  return cached?.data && cached.savedAt ? cached : null;
}

export function saveCachedLink(store: KeyValueStore, token: string, data: RepartidorLink, now = new Date()) {
  try {
    store.setItem(cacheKey(token), JSON.stringify({ data, savedAt: now.toISOString() }));
  } catch {
    // Sin espacio: el portal sigue funcionando, solo no habrá copia sin señal.
  }
}

/** Link anulado, vencido o inexistente: no se guardan más datos de clientes en el celular. */
export function forgetLink(store: KeyValueStore, token: string) {
  try {
    store.removeItem(cacheKey(token));
    store.removeItem(queueKey(token));
  } catch {
    // nada que hacer
  }
}

export function readQueue(store: KeyValueStore, token: string): QueuedAction[] {
  const queue = readJson<QueuedAction[]>(store, queueKey(token));
  return Array.isArray(queue) ? queue : [];
}

/** Guarda la cola. Las fotos van a `photoStore`; si una quedó acá y no cabe, se guarda la acción sin ella. */
export function saveQueue(store: KeyValueStore, token: string, actions: QueuedAction[]) {
  const queue = actions.map((action) => (action.photoStored ? { ...action, photo: null } : action));
  try {
    if (queue.length === 0) store.removeItem(queueKey(token));
    else store.setItem(queueKey(token), JSON.stringify(queue));
  } catch {
    try {
      store.setItem(queueKey(token), JSON.stringify(queue.map((action) => ({ ...action, photo: null }))));
    } catch {
      // Sin espacio: la cola sigue en memoria mientras la página esté abierta.
    }
  }
}

const REVISION_NOTE = {
  mal: "El producto no está como se entregó",
  no_tiene: "El cliente no tiene el producto que debía entregar",
};

/** Lo que el repartidor ya hizo sin señal se ve al instante, marcado «Por enviar». */
export function applyQueue(orders: RepartidorOrder[], queue: QueuedAction[]): RepartidorOrder[] {
  if (queue.length === 0) return orders;
  return orders.map((order) => {
    const mine = queue.filter((action) => action.orderId === order.orderId);
    if (mine.length === 0) return order;
    let next: RepartidorOrder = { ...order, driverPayments: [...(order.driverPayments ?? [])] };
    for (const action of mine) {
      if (action.type === "FAILED") {
        // Un entregado no cambia por un «No pude entregar» guardado antes.
        if (next.status !== "DELIVERED")
          next = { ...next, status: "FAILED", failureReason: action.reason, failureNote: action.note, pendingSync: true };
        continue;
      }
      if (action.type === "REVISION") {
        if (next.status === "DELIVERED" || !next.recojo) continue;
        const bien = action.resultado === "bien";
        next = {
          ...next,
          recojo: { ...next.recojo, resultado: action.resultado, porEnviar: true },
          status: bien ? "ASSIGNED" : "FAILED",
          failureReason: bien ? null : "OTRO",
          failureNote: bien ? null : REVISION_NOTE[action.resultado as "mal" | "no_tiene"],
          pendingSync: true,
        };
        continue;
      }
      const amount = action.amount ?? next.uncoveredAmount;
      next.driverPayments.push({ kind: action.type, method: action.method ?? "EFECTIVO", amount, status: "QUEUED" });
      const left = next.uncoveredAmount === null || amount === null ? null : Math.max(0, Math.round((next.uncoveredAmount - amount) * 100) / 100);
      // Sin el monto (la tienda lo oculta) se asume el saldo completo, igual que el servidor.
      next = { ...next, uncoveredAmount: left, needsCollection: left === null ? false : left > 0, pendingSync: true };
    }
    return next;
  });
}
