import type { KeyValueStore } from "./offline";

// Fotos que fallaron: se avisa a la tienda (Links repartidores › «Fotos que fallaron al subir»). Solo el tipo de foto,
// en qué paso falló y su tamaño; nunca datos del cliente. Sin señal, el aviso espera en el celular.

export type PhotoKind = "entrega" | "pago" | "deposito" | "no_entregado" | "recojo";

export interface PhotoFailure {
  orderId?: string;
  kind: PhotoKind;
  step: "elegir" | "reducir" | "subir";
  sizeBytes?: number;
  mime?: string;
  /** 0 = sin señal. */
  httpStatus?: number;
  elapsedMs?: number;
}

type Pending = PhotoFailure & { key: string };
type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const MAX_PENDING = 20;
const storageKey = (token: string) => `powip-rep:${token}:photo-failures`;

export function readFailures(store: KeyValueStore, token: string): Pending[] {
  try {
    const list = JSON.parse(store.getItem(storageKey(token)) ?? "[]") as Pending[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveFailures(store: KeyValueStore, token: string, list: Pending[]) {
  try {
    if (list.length) store.setItem(storageKey(token), JSON.stringify(list.slice(-MAX_PENDING)));
    else store.removeItem(storageKey(token));
  } catch {
    // Sin espacio: el aviso se pierde, la foto no.
  }
}

export function queueFailure(store: KeyValueStore, token: string, failure: PhotoFailure, key: string) {
  saveFailures(store, token, [...readFailures(store, token), { ...failure, mime: failure.mime?.slice(0, 60), key }]);
}

/** Manda los avisos guardados. Nunca lanza: un aviso no puede frenar la entrega. */
export async function sendFailures(fetchImpl: FetchLike, apiBase: string, store: KeyValueStore, token: string) {
  for (const { key, ...failure } of readFailures(store, token)) {
    try {
      const response = await fetchImpl(`${apiBase}/rep/${encodeURIComponent(token)}/photo-failures`, {
        method: "POST",
        headers: { "Idempotency-Key": key, "Content-Type": "application/json" },
        body: JSON.stringify(failure),
        cache: "no-store",
      });
      if (response.status >= 500 || response.status === 429 || response.status === 408) return;
    } catch {
      return;
    }
    // Se vuelve a leer: pudo entrar otro aviso mientras tanto.
    saveFailures(store, token, readFailures(store, token).filter((item) => item.key !== key));
  }
}
