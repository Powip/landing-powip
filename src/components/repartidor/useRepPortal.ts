"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  blobToDataUrl,
  closeDayBody,
  closeDayUrl,
  type CodeAction,
  codeActionUrl,
  depositUrl,
  NEED_SIGNAL,
  postForm,
  postJson,
  sendAction,
} from "./actions";
import { photoMetaFields } from "./photoMeta";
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
  RepartidorVoucherMethod,
} from "./types";

const POLL_MS = 20000;
export const NOT_FOUND = "Este link no existe o ya no está disponible.";
export const CLOSE_NEEDS_SIGNAL = "Necesitas señal para cerrar el día. Intenta de nuevo cuando tengas conexión.";
export const DEPOSIT_NEEDS_SIGNAL = "Necesitas señal para enviar el comprobante. Intenta de nuevo cuando tengas conexión.";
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
  validateCode: (order: OrderRef, codigo: string, photo: Blob) => Promise<CodeResult<RepartidorDelivered>>;
  /** Pide a la tienda que libere la entrega (el cliente no tiene su código). */
  requestRelease: (order: OrderRef) => Promise<CodeResult<{ orderId: string; releaseStatus: "REQUESTED" }>>;
  /** Marca entregado un pedido que la tienda liberó. */
  deliverReleased: (order: OrderRef, photo: Blob) => Promise<CodeResult<RepartidorDelivered>>;
  /** La tienda no pide el código: entrega con foto (el cobro sigue siendo obligatorio; el servidor lo valida). */
  deliverNoCode: (order: OrderRef, photo: Blob) => Promise<CodeResult<RepartidorDelivered>>;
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

const memoryStore = (): KeyValueStore => {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
};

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
  const url = token && apiBase ? `${apiBase}/rep/${encodeURIComponent(token)}` : null;

  const setQueueBoth = useCallback(
    (next: QueuedAction[]) => {
      queueRef.current = next;
      setQueue(next);
      saveQueue(store, token, next);
    },
    [store, token],
  );

  const load = useCallback(async () => {
    if (!url) return;
    const id = ++requestId.current;
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (id !== requestId.current) return;
      if (response.status === 404) {
        forgetLink(store, token);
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
  }, [store, token, url]);

  /** Reintenta la cola en orden; se detiene en el primer fallo de red. */
  const flush = useCallback(async () => {
    if (!apiBase || flushing.current || queueRef.current.length === 0) return;
    flushing.current = true;
    let sentAny = false;
    try {
      for (const action of [...queueRef.current]) {
        const outcome = await sendAction(fetch, apiBase, token, action);
        if (outcome.kind === "retry") break;
        setQueueBoth(queueRef.current.filter((item) => item.key !== action.key));
        if (outcome.kind === "rejected") setRejected((list) => [...list, `${action.orderNumber}: ${outcome.message}`]);
        else sentAny = true;
      }
    } finally {
      flushing.current = false;
    }
    if (sentAny) await load();
  }, [apiBase, load, setQueueBoth, token]);

  useEffect(() => {
    if (!url) return;
    const saved = readQueue(store, token);
    queueRef.current = saved;
    setQueue(saved);
    stopped.current = false;
    void load().then(flush);
    const interval = setInterval(() => {
      if (stopped.current) return clearInterval(interval);
      void flush().then(load);
    }, POLL_MS);
    const onOnline = () => void flush().then(load);
    const onOffline = () => setOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [flush, load, store, token, url]);

  /** Envía la acción; sin señal o con el servidor caído la deja en cola con su llave. */
  const submitAction = useCallback(
    async (action: QueuedAction): Promise<ActionResult> => {
      if (!apiBase) return { kind: "rejected", message: "Portal sin configurar." };
      const outcome =
        typeof navigator !== "undefined" && navigator.onLine === false
          ? ({ kind: "retry" } as const)
          : await sendAction(fetch, apiBase, token, action);
      if (outcome.kind === "rejected") return outcome;
      if (outcome.kind === "retry") {
        setQueueBoth([...queueRef.current, action]);
        setOffline(true);
        return { kind: "queued" };
      }
      await load();
      return { kind: "sent" };
    },
    [apiBase, load, setQueueBoth, token],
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

  // Entregas: llevan la foto obligatoria, así que van en multipart (el servidor la exige antes de contar el código).
  const deliveryAction = useCallback(
    async (action: "validar" | "deliver-released" | "deliver-no-code", order: OrderRef, fields: Record<string, string>, photo: Blob): Promise<CodeResult<RepartidorDelivered>> => {
      if (!apiBase) return { ok: false, status: 0, message: "Portal sin configurar." };
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setOffline(true);
        return { ok: false, status: 0, message: NEED_SIGNAL };
      }
      const outcome = await postForm<RepartidorDelivered>(
        fetch,
        codeActionUrl(apiBase, token, action, order.orderId),
        newIdempotencyKey(),
        { ...fields, ...photoMetaFields(photo) },
        photo,
      );
      if (!outcome.ok && outcome.status === 0) setOffline(true);
      if (outcome.ok || outcome.status !== 0) await load();
      return outcome;
    },
    [apiBase, load, token],
  );

  const validateCode = useCallback<RepPortalState["validateCode"]>(
    (order, codigo, photo) => deliveryAction("validar", order, { orderId: order.orderId, codigo }, photo),
    [deliveryAction],
  );
  const requestRelease = useCallback<RepPortalState["requestRelease"]>(
    (order) => codeAction("release-request", order, null),
    [codeAction],
  );
  const deliverReleased = useCallback<RepPortalState["deliverReleased"]>(
    (order, photo) => deliveryAction("deliver-released", order, {}, photo),
    [deliveryAction],
  );

  const deliverNoCode = useCallback<RepPortalState["deliverNoCode"]>(
    (order, photo) => deliveryAction("deliver-no-code", order, {}, photo),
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
      if (!outcome.ok && outcome.status === 0) {
        setOffline(true);
        return { ...outcome, message: DEPOSIT_NEEDS_SIGNAL };
      }
      depositKey.current = null;
      await load();
      return outcome;
    },
    [apiBase, load, token],
  );

  const shown = useMemo(() => (data ? { ...data, orders: applyQueue(data.orders, queue) } : null), [data, queue]);

  return {
    data: shown,
    loading,
    error,
    offline,
    savedAt,
    pending: queue.length,
    rejected,
    dismissRejected: () => setRejected([]),
    markFailed,
    collect,
    validateCode,
    requestRelease,
    deliverReleased,
    deliverNoCode,
    closeDay,
    deposit,
  };
}
