"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  blobToDataUrl,
  closeDayBody,
  closeDayUrl,
  type CodeAction,
  codeActionUrl,
  dataUrlToBlob,
  depositUrl,
  isTemporary,
  missingUrl,
  NEED_SIGNAL,
  photoUrl,
  postForm,
  postJson,
  reviewPhotoUrl,
  sendAction,
} from "./actions";
import type { DeliveryProof } from "./DeliveryPhotoField";
import { type PhotoFailure, type PhotoKind, queueFailure, sendFailures } from "./photoFailures";
import { photoMetaFields } from "./photoMeta";
import { devicePhotoStore, type StoredPhoto } from "./photoStore";
import {
  applyQueue,
  forgetLink,
  type KeyValueStore,
  type QueuedAction,
  readCachedLink,
  readQueue,
  saveCachedLink,
  saveQueue,
} from "./offline";
import type {
  RepartidorCashDeposit,
  RepartidorCloseInput,
  RepartidorClosing,
  RepartidorCollectKind,
  RepartidorDelivered,
  RepartidorFailureReason,
  RepartidorLink,
  RepartidorRevision,
  RepartidorVoucherMethod,
} from "./types";

const POLL_MS = 20000;
export const NOT_FOUND = "Este link no existe o ya no está disponible.";
export const CLOSE_NEEDS_SIGNAL = "Necesitas señal para cerrar el día. Intenta de nuevo cuando tengas conexión.";
export const DEPOSIT_NEEDS_SIGNAL = "Necesitas señal para enviar el comprobante. Intenta de nuevo cuando tengas conexión.";
export const MISSING_NEEDS_SIGNAL = "Necesitas señal para avisar qué falta. Intenta de nuevo cuando tengas conexión.";
const GENERIC_ERROR = "No pudimos cargar tus pedidos. Revisa tu conexión y vuelve a abrir el link.";

export type ActionResult = { kind: "sent" } | { kind: "queued" } | { kind: "rejected"; message: string };

/** Resultado de las acciones del código (solo con señal; no se encolan). `status` 423 = código bloqueado. */
export type CodeResult<T> = { ok: true; data: T } | { ok: false; status: number; message: string };
type OrderRef = { orderId: string; orderNumber: string };

export interface RepPortalState {
  data: RepartidorLink | null;
  loading: boolean;
  error: string | null;
  /** Sin señal: `data` es la última copia guardada, de la hora `savedAt`. */
  offline: boolean;
  savedAt: string | null;
  pending: number;
  /** Fotos de entregas que todavía no subieron: mientras haya, no se cierra el día. */
  photosPending: number;
  retryPhotos: () => void;
  /** Otra foto para una entrega ya registrada. */
  addPhoto: (order: OrderRef, photo: Blob) => Promise<void>;
  /** FEAT-44: revisión de lo que entrega el cliente. Sin señal queda en cola; la foto sube aparte. */
  review: (order: OrderRef, resultado: RepartidorRevision, photo: Blob | null) => Promise<ActionResult>;
  /** Otra foto para una revisión ya registrada. */
  addReviewPhoto: (order: OrderRef, photo: Blob) => Promise<void>;
  /** «Falta un producto» (lista vacía = no faltaba nada). Solo con señal. */
  reportMissing: (order: OrderRef, items: Array<{ itemId: string; cantidad: number }>) => Promise<CodeResult<{ uncovered: number }>>;
  reportPhotoFailure: (failure: PhotoFailure) => void;
  /** Acciones que el servidor rechazó al reintentar (se muestran una vez). */
  rejected: string[];
  dismissRejected: () => void;
  markFailed: (
    order: { orderId: string; orderNumber: string },
    input: { reason: RepartidorFailureReason; note: string | null; photo: Blob | null },
  ) => Promise<ActionResult>;
  /** Valida el código del cliente y, si es correcto, marca el pedido entregado. */
  /** Parte 4: «Me pagó en efectivo» o voucher con foto. Sin señal queda en cola, como «No pude entregar». */
  collect: (
    order: OrderRef,
    input: { kind: RepartidorCollectKind; method: RepartidorVoucherMethod | null; amount: number | null; photo: Blob | null },
  ) => Promise<ActionResult>;
  validateCode: (order: OrderRef, codigo: string, proof: DeliveryProof) => Promise<CodeResult<RepartidorDelivered>>;
  /** Pide a la tienda que libere la entrega (el cliente no tiene su código). */
  requestRelease: (order: OrderRef) => Promise<CodeResult<{ orderId: string; releaseStatus: "REQUESTED" }>>;
  /** Cobró menos que el saldo: pide a la tienda que autorice la entrega. */
  requestShort: (order: OrderRef) => Promise<CodeResult<{ orderId: string; state: "REQUESTED" | "APPROVED"; missing: number }>>;
  /** Marca entregado un pedido que la tienda liberó. */
  deliverReleased: (order: OrderRef, proof: DeliveryProof) => Promise<CodeResult<RepartidorDelivered>>;
  /** La tienda no pide el código: entrega con foto (el cobro sigue siendo obligatorio; el servidor lo valida). */
  deliverNoCode: (order: OrderRef, proof: DeliveryProof) => Promise<CodeResult<RepartidorDelivered>>;
  /**
   * Parte 5: cierra el día. Solo con señal. Usa la misma Idempotency-Key hasta que el cierre pasa: un reintento tras
   * un corte recibe la primera respuesta sin cerrar dos veces (el servidor no guarda los rechazos de validación).
   */
  closeDay: (input: RepartidorCloseInput) => Promise<CodeResult<{ status: "CLOSED"; closing: RepartidorClosing }>>;
  /** Entrega validada: comprobante del Yape o depósito del efectivo a la tienda. Solo con señal. */
  deposit: (input: {
    method: RepartidorVoucherMethod;
    amount: number;
    photo: Blob;
  }) => Promise<CodeResult<{ summary: RepartidorCashDeposit; message: string }>>;
}

function browserStore(): KeyValueStore | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** uuid v4; `randomUUID` solo existe en https/localhost. */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const ACTION_PHOTO_KIND: Partial<Record<QueuedAction["type"], PhotoKind>> = { FAILED: "no_entregado", VOUCHER: "pago", REVISION: "recojo" };

/** Una entrega y un recojo del mismo pedido pueden tener cada uno su foto por subir. */
const photoSlot = (photo: Pick<StoredPhoto, "orderId" | "kind">) => (photo.kind === "recojo" ? `${photo.orderId}:recojo` : photo.orderId);

const memoryStore = (): KeyValueStore => {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
};

/** Guarda en IndexedDB la foto de una acción en cola. Si no se puede, la foto sigue en la cola como antes. */
async function storeActionPhoto(action: QueuedAction, token: string): Promise<QueuedAction> {
  if (!action.photo) return action;
  try {
    await devicePhotoStore.put({
      key: action.key, token, orderId: action.orderId, orderNumber: action.orderNumber, kind: "action",
      blob: dataUrlToBlob(action.photo), meta: action.meta ?? {}, confirmed: true, createdAt: action.createdAt,
    });
    return { ...action, photoStored: true };
  } catch {
    return action;
  }
}

/** Después de recargar la página, la foto de la acción vuelve desde IndexedDB. */
async function withStoredPhoto(action: QueuedAction, token: string): Promise<QueuedAction> {
  if (action.photo || !action.photoStored) return action;
  try {
    const stored = (await devicePhotoStore.list(token)).find((photo) => photo.key === action.key);
    return stored ? { ...action, photo: await blobToDataUrl(stored.blob) } : action;
  } catch {
    return action;
  }
}

// Portal del repartidor: consulta GET /rep/:token cada 20 s, guarda la última lista para cuando no hay señal y
// envía las acciones con cola. Propio del portal para no tocar usePollingResource (lo usa también el rastreo).
export function useRepPortal(token: string, apiBase: string | undefined): RepPortalState {
  const store = useMemo(() => browserStore() ?? memoryStore(), []);
  const [data, setData] = useState<RepartidorLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [queue, setQueue] = useState<QueuedAction[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const queueRef = useRef<QueuedAction[]>([]);
  const flushing = useRef(false);
  const requestId = useRef(0);
  const stopped = useRef(false);
  const [photos, setPhotos] = useState<StoredPhoto[]>([]);
  const [photoErrors, setPhotoErrors] = useState<Record<string, string>>({});
  const photosRef = useRef<StoredPhoto[]>([]);
  const uploading = useRef(false);
  /** Una falla se avisa una vez por foto y motivo, no en cada reintento. */
  const reported = useRef(new Set<string>());
  const url = token && apiBase ? `${apiBase}/rep/${encodeURIComponent(token)}` : null;

  const setQueueBoth = useCallback(
    (next: QueuedAction[]) => {
      queueRef.current = next;
      setQueue(next);
      saveQueue(store, token, next);
    },
    [store, token],
  );

  const setPhotosBoth = useCallback((next: StoredPhoto[]) => {
    photosRef.current = next;
    setPhotos(next);
  }, []);

  /** Quita del celular lo guardado: los datos y las fotos de clientes no se quedan cuando el link ya no sirve. */
  const forgetPhotos = useCallback(
    async (which: (photo: StoredPhoto) => boolean) => {
      setPhotosBoth(photosRef.current.filter((photo) => !which(photo)));
      try {
        for (const photo of await devicePhotoStore.list(token)) if (which(photo)) await devicePhotoStore.remove(photo.key);
      } catch {
        // Sin IndexedDB no hay nada guardado.
      }
    },
    [setPhotosBoth, token],
  );

  const reportPhotoFailure = useCallback(
    (failure: PhotoFailure) => {
      if (!apiBase) return;
      queueFailure(store, token, failure, newIdempotencyKey());
      void sendFailures(fetch, apiBase, store, token);
    },
    [apiBase, store, token],
  );

  const reportUpload = useCallback(
    (key: string, failure: Omit<PhotoFailure, "step">) => {
      const id = `${key}:${failure.httpStatus}`;
      if (reported.current.has(id)) return;
      reported.current.add(id);
      reportPhotoFailure({ ...failure, step: "subir" });
    },
    [reportPhotoFailure],
  );

  const load = useCallback(async () => {
    if (!url) return;
    const id = ++requestId.current;
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (id !== requestId.current) return;
      if (response.status === 404) {
        forgetLink(store, token);
        void forgetPhotos(() => true);
        setData(null);
        setError(NOT_FOUND);
        return;
      }
      if (!response.ok) throw new Error(String(response.status));
      const link = (await response.json()) as RepartidorLink;
      if (id !== requestId.current) return;
      if (link.active) saveCachedLink(store, token, link);
      else {
        forgetLink(store, token);
        // Cerrado o vencido, las fotos de lo ya entregado siguen subiendo; anulado, no.
        void forgetPhotos((photo) => link.status === "CANCELLED" || photo.kind === "action");
        stopped.current = true;
      }
      setData(link);
      setError(null);
      setOffline(false);
      setSavedAt(null);
    } catch {
      if (id !== requestId.current) return;
      const cached = readCachedLink(store, token);
      setOffline(true);
      if (cached) {
        setData((current) => current ?? cached.data);
        setSavedAt((current) => current ?? cached.savedAt);
      } else setError((current) => current ?? GENERIC_ERROR);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [forgetPhotos, store, token, url]);

  /** Sube las fotos de entregas ya registradas, de a una. La que falla por señal queda para el próximo intento. */
  const flushPhotos = useCallback(async () => {
    if (!apiBase || uploading.current) return;
    uploading.current = true;
    let changed = false;
    try {
      for (const photo of [...photosRef.current]) {
        // La revisión todavía no salió: su foto va después.
        const reviewing = (action: QueuedAction) => action.type === "REVISION" && action.orderId === photo.orderId;
        if (photo.kind === "recojo" && !stopped.current && queueRef.current.some(reviewing)) continue;
        const target = photo.kind === "recojo" ? reviewPhotoUrl : photoUrl;
        const started = Date.now();
        const outcome = await postForm(fetch, target(apiBase, token, photo.orderId), photo.key, photo.meta, photo.blob);
        if (!outcome.ok) {
          // Quedó guardada pero la entrega nunca se registró: no es una foto que falló.
          if (photo.confirmed || isTemporary(outcome.status))
            reportUpload(photo.key, {
              kind: photo.kind === "recojo" ? "recojo" : "entrega", orderId: photo.orderId, httpStatus: outcome.status, sizeBytes: photo.blob.size,
              mime: photo.blob.type, elapsedMs: Date.now() - started,
            });
          if (isTemporary(outcome.status)) break;
          if (photo.confirmed) setPhotoErrors((errors) => ({ ...errors, [photoSlot(photo)]: outcome.message }));
        }
        changed = true;
        setPhotosBoth(photosRef.current.filter((item) => item.key !== photo.key));
        await devicePhotoStore.remove(photo.key).catch(() => undefined);
      }
    } finally {
      uploading.current = false;
    }
    if (changed && !stopped.current) await load();
  }, [apiBase, load, reportUpload, setPhotosBoth, token]);

  const reportAction = useCallback(
    (action: QueuedAction, httpStatus: number) => {
      const kind = ACTION_PHOTO_KIND[action.type];
      // Un rechazo de la acción (pedido reasignado, monto pasado) no es una falla de la foto; 413 y 415 sí.
      if (!kind || !action.photo || !(isTemporary(httpStatus) || httpStatus === 413 || httpStatus === 415)) return;
      const blob = dataUrlToBlob(action.photo);
      reportUpload(action.key, { kind, orderId: action.orderId, httpStatus, sizeBytes: blob.size, mime: blob.type });
    },
    [reportUpload],
  );

  /** Reintenta la cola en orden; se detiene en el primer fallo de red. Devuelve el motivo si rechazaron `mine`. */
  const flush = useCallback(async (mine?: string): Promise<string | null> => {
    if (!apiBase || flushing.current || queueRef.current.length === 0) return null;
    flushing.current = true;
    let sentAny = false;
    let refused: string | null = null;
    try {
      for (const queued of [...queueRef.current]) {
        const action = await withStoredPhoto(queued, token);
        const outcome = await sendAction(fetch, apiBase, token, action);
        if (outcome.kind !== "sent") reportAction(action, outcome.status);
        if (outcome.kind === "retry") break;
        setQueueBoth(queueRef.current.filter((item) => item.key !== action.key));
        if (action.photoStored) await devicePhotoStore.remove(action.key).catch(() => undefined);
        if (outcome.kind === "rejected") {
          if (action.key === mine) refused = outcome.message;
          else setRejected((list) => [...list, `${action.orderNumber}: ${outcome.message}`]);
          // Una revisión que no se registró no tiene foto que subir.
          if (action.type === "REVISION" && !queueRef.current.some((item) => item.type === "REVISION" && item.orderId === action.orderId))
            await forgetPhotos((photo) => photo.kind === "recojo" && photo.orderId === action.orderId);
        } else sentAny = true;
      }
    } finally {
      flushing.current = false;
    }
    if (sentAny) await load();
    return refused;
  }, [apiBase, forgetPhotos, load, reportAction, setQueueBoth, token]);

  useEffect(() => {
    if (!url) return;
    const saved = readQueue(store, token);
    queueRef.current = saved;
    setQueue(saved);
    stopped.current = false;
    void devicePhotoStore
      .list(token)
      .then((saved) => {
        const known = new Set(photosRef.current.map((photo) => photo.key));
        setPhotosBoth([...saved.filter((photo) => photo.kind !== "action" && !known.has(photo.key)), ...photosRef.current]);
      })
      .catch(() => undefined)
      .then(load)
      .then(() => flush())
      .then(flushPhotos);
    if (apiBase) void sendFailures(fetch, apiBase, store, token);
    const sync = async () => {
      if (!stopped.current) await flush().then(load);
      if (photosRef.current.length > 0) await flushPhotos();
      if (apiBase) await sendFailures(fetch, apiBase, store, token);
    };
    const interval = setInterval(() => {
      // Con el link cerrado solo se sigue si quedan fotos por subir.
      if (stopped.current && photosRef.current.length === 0) return clearInterval(interval);
      void sync();
    }, POLL_MS);
    const onOnline = () => void sync();
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [apiBase, flush, flushPhotos, load, setPhotosBoth, store, token, url]);

  /**
   * Envía la acción; sin señal o con el servidor caído la deja en cola con su llave. Si el pedido ya tiene algo en cola,
   * va detrás: mandarla directo haría que lo anterior llegue después y la pise.
   */
  const submitAction = useCallback(
    async (action: QueuedAction): Promise<ActionResult> => {
      if (!apiBase) return { kind: "rejected", message: "Portal sin configurar." };
      if (queueRef.current.some((item) => item.orderId === action.orderId)) {
        setQueueBoth([...queueRef.current, await storeActionPhoto(action, token)]);
        const refused = await flush(action.key);
        if (refused) return { kind: "rejected", message: refused };
        return { kind: queueRef.current.some((item) => item.key === action.key) ? "queued" : "sent" };
      }
      const outcome =
        typeof navigator !== "undefined" && navigator.onLine === false
          ? ({ kind: "retry", status: 0 } as const)
          : await sendAction(fetch, apiBase, token, action);
      if (outcome.kind !== "sent") reportAction(action, outcome.status);
      if (outcome.kind === "rejected") return outcome;
      if (outcome.kind === "retry") {
        setQueueBoth([...queueRef.current, await storeActionPhoto(action, token)]);
        setOffline(true);
        return { kind: "queued" };
      }
      await load();
      return { kind: "sent" };
    },
    [apiBase, flush, load, reportAction, setQueueBoth, token],
  );

  const markFailed = useCallback<RepPortalState["markFailed"]>(
    async (order, input) =>
      submitAction({
        type: "FAILED",
        key: newIdempotencyKey(),
        orderId: order.orderId,
        orderNumber: order.orderNumber,
        reason: input.reason,
        note: input.note?.trim() || null,
        photo: input.photo ? await blobToDataUrl(input.photo) : null,
        meta: photoMetaFields(input.photo),
        createdAt: new Date().toISOString(),
      }),
    [submitAction],
  );

  /** Cambia la foto de recojo de un pedido: la de una revisión anterior ya no sirve. */
  const keepReviewPhoto = useCallback(
    async (order: OrderRef, photo: Blob | null): Promise<StoredPhoto | null> => {
      await forgetPhotos((item) => item.kind === "recojo" && item.orderId === order.orderId);
      setPhotoErrors((errors) => Object.fromEntries(Object.entries(errors).filter(([slot]) => slot !== `${order.orderId}:recojo`)));
      if (!photo) return null;
      const record: StoredPhoto = {
        key: newIdempotencyKey(), token, orderId: order.orderId, orderNumber: order.orderNumber, kind: "recojo",
        blob: photo, meta: photoMetaFields(photo), confirmed: false, createdAt: new Date().toISOString(),
      };
      return devicePhotoStore.put(record).then(
        () => record,
        () => null,
      );
    },
    [forgetPhotos, token],
  );

  const review = useCallback<RepPortalState["review"]>(
    async (order, resultado, photo) => {
      const stored = await keepReviewPhoto(order, photo);
      const result = await submitAction({
        type: "REVISION",
        key: newIdempotencyKey(),
        orderId: order.orderId,
        orderNumber: order.orderNumber,
        resultado,
        photoPending: stored !== null,
        photo: photo && !stored ? await blobToDataUrl(photo) : null,
        meta: photoMetaFields(photo),
        createdAt: new Date().toISOString(),
      });
      if (!stored) return result;
      if (result.kind === "rejected") await devicePhotoStore.remove(stored.key).catch(() => undefined);
      else {
        const confirmed = { ...stored, confirmed: true };
        setPhotosBoth([...photosRef.current, confirmed]);
        await devicePhotoStore.put(confirmed).catch(() => undefined);
        if (result.kind === "sent") void flushPhotos();
      }
      return result;
    },
    [flushPhotos, keepReviewPhoto, setPhotosBoth, submitAction],
  );

  const addReviewPhoto = useCallback<RepPortalState["addReviewPhoto"]>(
    async (order, photo) => {
      const stored = await keepReviewPhoto(order, photo);
      const record: StoredPhoto = stored ?? {
        key: newIdempotencyKey(), token, orderId: order.orderId, orderNumber: order.orderNumber, kind: "recojo",
        blob: photo, meta: photoMetaFields(photo), confirmed: true, createdAt: new Date().toISOString(),
      };
      setPhotosBoth([...photosRef.current, { ...record, confirmed: true }]);
      await flushPhotos();
    },
    [flushPhotos, keepReviewPhoto, setPhotosBoth, token],
  );

  const reportMissing = useCallback<RepPortalState["reportMissing"]>(
    async (order, items) => {
      if (!apiBase) return { ok: false, status: 0, message: "Portal sin configurar." };
      const outcome =
        typeof navigator !== "undefined" && navigator.onLine === false
          ? ({ ok: false, status: 0, message: MISSING_NEEDS_SIGNAL } as const)
          : await postJson<{ uncovered: number }>(fetch, missingUrl(apiBase, token, order.orderId), newIdempotencyKey(), { items });
      if (!outcome.ok && outcome.status === 0) {
        setOffline(true);
        return { ...outcome, message: MISSING_NEEDS_SIGNAL };
      }
      await load();
      return outcome;
    },
    [apiBase, load, token],
  );

  const collect = useCallback<RepPortalState["collect"]>(
    async (order, input) =>
      submitAction({
        type: input.kind,
        key: newIdempotencyKey(),
        orderId: order.orderId,
        orderNumber: order.orderNumber,
        method: input.kind === "VOUCHER" ? input.method : null,
        amount: input.amount,
        photo: input.photo ? await blobToDataUrl(input.photo) : null,
        meta: photoMetaFields(input.photo),
        createdAt: new Date().toISOString(),
      }),
    [submitAction],
  );

  // El código se valida en el servidor: sin señal no se encola (diseño, sección 10). Llave nueva por intento.
  const codeAction = useCallback(
    async <T,>(action: CodeAction, order: OrderRef, body: Record<string, unknown> | null): Promise<CodeResult<T>> => {
      if (!apiBase) return { ok: false, status: 0, message: "Portal sin configurar." };
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setOffline(true);
        return { ok: false, status: 0, message: NEED_SIGNAL };
      }
      const outcome = await postJson<T>(fetch, codeActionUrl(apiBase, token, action, order.orderId), newIdempotencyKey(), body);
      if (!outcome.ok && outcome.status === 0) setOffline(true);
      // Éxito o rechazo (intentos que quedan, bloqueo, liberación): la lista se recarga para mostrar el estado real.
      if (outcome.ok || outcome.status !== 0) await load();
      return outcome;
    },
    [apiBase, load, token],
  );

  /**
   * Entregas: primero se guarda la foto en el celular, después se confirma la entrega (un envío chico, que pasa con mala
   * señal) y la foto sube aparte. Si el celular no deja guardarla, viaja junto con la entrega.
   */
  const deliveryAction = useCallback(
    async (
      action: "validar" | "deliver-released" | "deliver-no-code",
      order: OrderRef,
      fields: Record<string, string>,
      proof: DeliveryProof,
    ): Promise<CodeResult<RepartidorDelivered>> => {
      if (!apiBase) return { ok: false, status: 0, message: "Portal sin configurar." };
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setOffline(true);
        return { ok: false, status: 0, message: NEED_SIGNAL };
      }
      const photo = "photo" in proof ? proof.photo : null;
      let stored: StoredPhoto | null = null;
      if (photo) {
        const record: StoredPhoto = {
          key: newIdempotencyKey(), token, orderId: order.orderId, orderNumber: order.orderNumber, kind: "delivery",
          blob: photo, meta: photoMetaFields(photo), confirmed: false, createdAt: new Date().toISOString(),
        };
        stored = await devicePhotoStore.put(record).then(
          () => record,
          () => null,
        );
      }
      // Sin foto porque la tienda no la pide: no viaja ni foto ni motivo (el servidor lo registra como «sin foto»).
      const extra: Record<string, string> =
        "skipPhoto" in proof ? {} : "noPhotoReason" in proof ? { noPhotoReason: proof.noPhotoReason } : stored ? { photoPending: "true" } : photoMetaFields(photo);
      const outcome = await postForm<RepartidorDelivered>(
        fetch,
        codeActionUrl(apiBase, token, action, order.orderId),
        newIdempotencyKey(),
        { ...fields, ...extra },
        stored ? null : photo,
      );
      if (stored && outcome.ok) {
        const confirmed = { ...stored, confirmed: true };
        setPhotosBoth([...photosRef.current, confirmed]);
        await devicePhotoStore.put(confirmed).catch(() => undefined);
      } else if (stored && !outcome.ok) {
        // Se cortó la señal: la entrega pudo quedar registrada igual. Se intenta subir; si no quedó, se descarta.
        if (isTemporary(outcome.status)) setPhotosBoth([...photosRef.current, stored]);
        else await devicePhotoStore.remove(stored.key).catch(() => undefined);
      }
      if (!outcome.ok && outcome.status === 0) setOffline(true);
      if (outcome.ok || outcome.status !== 0) await load();
      if (stored && outcome.ok) void flushPhotos();
      return outcome;
    },
    [apiBase, flushPhotos, load, setPhotosBoth, token],
  );

  const addPhoto = useCallback<RepPortalState["addPhoto"]>(
    async (order, photo) => {
      const record: StoredPhoto = {
        key: newIdempotencyKey(), token, orderId: order.orderId, orderNumber: order.orderNumber, kind: "delivery",
        blob: photo, meta: photoMetaFields(photo), confirmed: true, createdAt: new Date().toISOString(),
      };
      await devicePhotoStore.put(record).catch(() => undefined);
      setPhotoErrors((errors) => Object.fromEntries(Object.entries(errors).filter(([orderId]) => orderId !== order.orderId)));
      setPhotosBoth([...photosRef.current, record]);
      await flushPhotos();
    },
    [flushPhotos, setPhotosBoth, token],
  );

  const validateCode = useCallback<RepPortalState["validateCode"]>(
    (order, codigo, proof) => deliveryAction("validar", order, { orderId: order.orderId, codigo }, proof),
    [deliveryAction],
  );
  const requestRelease = useCallback<RepPortalState["requestRelease"]>(
    (order) => codeAction("release-request", order, null),
    [codeAction],
  );
  const requestShort = useCallback<RepPortalState["requestShort"]>(
    (order) => codeAction("short-request", order, null),
    [codeAction],
  );
  const deliverReleased = useCallback<RepPortalState["deliverReleased"]>(
    (order, proof) => deliveryAction("deliver-released", order, {}, proof),
    [deliveryAction],
  );

  const deliverNoCode = useCallback<RepPortalState["deliverNoCode"]>(
    (order, proof) => deliveryAction("deliver-no-code", order, {}, proof),
    [deliveryAction],
  );

  const closeKey = useRef<string | null>(null);
  const closeDay = useCallback<RepPortalState["closeDay"]>(
    async (input) => {
      if (!apiBase) return { ok: false, status: 0, message: "Portal sin configurar." };
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setOffline(true);
        return { ok: false, status: 0, message: CLOSE_NEEDS_SIGNAL };
      }
      closeKey.current ??= newIdempotencyKey();
      const outcome = await postJson<{ status: "CLOSED"; closing: RepartidorClosing }>(
        fetch,
        closeDayUrl(apiBase, token),
        closeKey.current,
        closeDayBody(input),
      );
      if (!outcome.ok && outcome.status === 0) {
        setOffline(true);
        return { ...outcome, message: CLOSE_NEEDS_SIGNAL };
      }
      if (outcome.ok) closeKey.current = null;
      // Cerrado: llega active:false con el resumen. Rechazado: la tienda pudo cerrarlo o haber nuevos pedidos.
      await load();
      return outcome;
    },
    [apiBase, load, token],
  );

  // Misma llave mientras el envío no pase: un reintento tras un corte no crea dos comprobantes.
  const depositKey = useRef<string | null>(null);
  const deposit = useCallback<RepPortalState["deposit"]>(
    async (input) => {
      if (!apiBase) return { ok: false, status: 0, message: "Portal sin configurar." };
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setOffline(true);
        return { ok: false, status: 0, message: DEPOSIT_NEEDS_SIGNAL };
      }
      depositKey.current ??= newIdempotencyKey();
      const outcome = await postForm<{ summary: RepartidorCashDeposit; message: string }>(
        fetch,
        depositUrl(apiBase, token),
        depositKey.current,
        { method: input.method, amount: input.amount.toFixed(2), ...photoMetaFields(input.photo) },
        input.photo,
        "file",
      );
      if (!outcome.ok && (isTemporary(outcome.status) || outcome.status === 413))
        reportUpload(depositKey.current, { kind: "deposito", httpStatus: outcome.status, sizeBytes: input.photo.size, mime: input.photo.type });
      if (!outcome.ok && outcome.status === 0) {
        setOffline(true);
        return { ...outcome, message: DEPOSIT_NEEDS_SIGNAL };
      }
      depositKey.current = null;
      await load();
      return outcome;
    },
    [apiBase, load, reportUpload, token],
  );

  const shown = useMemo(() => {
    if (!data) return null;
    const waiting = new Set(photos.map(photoSlot));
    const orders = applyQueue(data.orders, queue).map((order) => {
      const slot = `${order.orderId}:recojo`;
      const withReview = order.recojo
        ? { ...order, recojo: { ...order.recojo, fotoSubiendo: waiting.has(slot), fotoError: photoErrors[slot] } }
        : order;
      return waiting.has(order.orderId) || photoErrors[order.orderId]
        ? { ...withReview, photoWaiting: waiting.has(order.orderId), photoError: photoErrors[order.orderId] }
        : withReview;
    });
    return { ...data, orders };
  }, [data, photoErrors, photos, queue]);

  return {
    data: shown,
    loading,
    error,
    offline,
    savedAt,
    pending: queue.length,
    photosPending: photos.filter((photo) => photo.confirmed).length,
    retryPhotos: () => void flushPhotos(),
    addPhoto,
    review,
    addReviewPhoto,
    reportMissing,
    reportPhotoFailure,
    rejected,
    dismissRejected: () => setRejected([]),
    markFailed,
    collect,
    validateCode,
    requestRelease,
    requestShort,
    deliverReleased,
    deliverNoCode,
    closeDay,
    deposit,
  };
}
