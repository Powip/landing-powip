import type { RepartidorFailureReason, RepartidorLink, RepartidorOrder } from "./types";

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
  /** Foto ya comprimida, como data URL (se pierde si no cabe en el almacenamiento). */
  photo: string | null;
  createdAt: string;
}

export type QueuedAction = QueuedFailed;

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

/** Guarda la cola. Si la foto no cabe, se guarda sin ella antes que perder la acción. */
export function saveQueue(store: KeyValueStore, token: string, queue: QueuedAction[]) {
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

/** Lo que el repartidor ya hizo sin señal se ve al instante, marcado «Por enviar». */
export function applyQueue(orders: RepartidorOrder[], queue: QueuedAction[]): RepartidorOrder[] {
  if (queue.length === 0) return orders;
  return orders.map((order) => {
    const last = [...queue].reverse().find((action) => action.orderId === order.orderId);
    if (!last || order.status === "DELIVERED") return order;
    return { ...order, status: "FAILED", failureReason: last.reason, failureNote: last.note, pendingSync: true };
  });
}
