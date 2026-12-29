import type { QueuedAction } from "./offline";

// Envío de acciones del repartidor a ms-ventas. Cada acción lleva su Idempotency-Key: si el celular la manda dos
// veces (sin señal, doble toque), el servidor devuelve la primera respuesta sin repetir el cambio.

export type SendOutcome =
  | { kind: "sent" }
  /** Sin señal o servidor caído: queda en cola y se reintenta. */
  | { kind: "retry"; status: number }
  /** El servidor la rechazó (motivo inválido, link anulado…): no se reintenta. */
  | { kind: "rejected"; message: string; status: number };

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const GENERIC_REJECT = "No se pudo registrar. Intenta de nuevo.";
const UPLOAD_TIMEOUT_MS = 60_000;

/** Sin señal (0) o servidor ocupado: vale la pena reintentar. */
export const isTemporary = (status: number) => status === 0 || status >= 500 || status === 429 || status === 408;

/** Con mala señal una subida puede quedar colgada para siempre: se corta y se reintenta. */
const uploadSignal = () =>
  typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(UPLOAD_TIMEOUT_MS) : undefined;

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(",", 2);
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? "image/jpeg";
  const bytes = atob(body ?? "");
  const array = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) array[i] = bytes.charCodeAt(i);
  return new Blob([array], { type: mime });
}

const ACTION_PATH: Record<QueuedAction["type"], string> = {
  FAILED: "failed", VOUCHER: "voucher", CASH: "cash", REVISION: "revision",
};

export function actionUrl(apiBase: string, token: string, action: QueuedAction): string {
  return `${apiBase}/rep/${encodeURIComponent(token)}/orders/${encodeURIComponent(action.orderId)}/${ACTION_PATH[action.type]}`;
}

/** FAILED, REVISION y VOUCHER van en multipart (pueden llevar foto); CASH va en JSON. */
export function actionBody(action: QueuedAction): FormData | string {
  if (action.type === "CASH") return JSON.stringify(action.amount === null ? {} : { amount: action.amount });
  const form = new FormData();
  // Entrega validada: hora y ubicación de la foto (el servidor las ignora en links sin revisión).
  if (action.photo) for (const [name, value] of Object.entries(action.meta ?? {})) form.append(name, value);
  if (action.type === "FAILED") {
    form.append("reason", action.reason);
    if (action.note) form.append("note", action.note);
    if (action.photo) form.append("photo", dataUrlToBlob(action.photo), "foto.jpg");
    return form;
  }
  if (action.type === "REVISION") {
    form.append("resultado", action.resultado);
    if (action.photo) form.append("photo", dataUrlToBlob(action.photo), "recojo.jpg");
    else if (action.photoPending) form.append("photoPending", "true");
    return form;
  }
  form.append("method", action.method ?? "YAPE");
  if (action.amount !== null) form.append("amount", String(action.amount));
  if (action.photo) form.append("file", dataUrlToBlob(action.photo), "voucher.jpg");
  return form;
}

export async function sendAction(
  fetchImpl: FetchLike,
  apiBase: string,
  token: string,
  action: QueuedAction,
): Promise<SendOutcome> {
  let response: Response;
  try {
    response = await fetchImpl(actionUrl(apiBase, token, action), {
      method: "POST",
      headers: { "Idempotency-Key": action.key, ...(action.type === "CASH" ? { "Content-Type": "application/json" } : {}) },
      body: actionBody(action),
      cache: "no-store",
      signal: uploadSignal(),
    });
  } catch {
    return { kind: "retry", status: 0 };
  }
  if (response.ok) return { kind: "sent" };
  if (isTemporary(response.status)) return { kind: "retry", status: response.status };
  let message = GENERIC_REJECT;
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string" && !/Exception$/.test(body.message)) message = body.message;
    else if (Array.isArray(body.message) && typeof body.message[0] === "string") message = body.message[0];
  } catch {
    // respuesta sin JSON
  }
  return { kind: "rejected", message, status: response.status };
}

// Parte 3: código de entrega. Estas acciones NO van a la cola sin señal: el código se valida en el servidor
// (diseño, sección 10), así que sin conexión se avisa y el repartidor reintenta.

export type CodeAction = "validar" | "release-request" | "short-request" | "deliver-released" | "deliver-no-code";

const SERVER_DOWN = "No se pudo registrar ahora. Intenta de nuevo en un momento.";
export const NEED_SIGNAL = "Necesitas señal para validar el código. Intenta de nuevo cuando tengas conexión.";

export type PostOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

/** Entrega validada: comprobante del Yape o depósito del efectivo a la tienda. Solo con señal. */
export function depositUrl(apiBase: string, token: string): string {
  return `${apiBase}/rep/${encodeURIComponent(token)}/deposit`;
}

/** Foto de una entrega ya registrada: sube aparte, con su propio id como llave. */
export function photoUrl(apiBase: string, token: string, orderId: string): string {
  return `${apiBase}/rep/${encodeURIComponent(token)}/orders/${encodeURIComponent(orderId)}/photo`;
}

/** FEAT-44: la foto de lo que entregó el cliente, después de su revisión. */
export function reviewPhotoUrl(apiBase: string, token: string, orderId: string): string {
  return `${apiBase}/rep/${encodeURIComponent(token)}/orders/${encodeURIComponent(orderId)}/revision/photo`;
}

/** FEAT-44: «Falta un producto». Solo con señal: el cobro lo recalcula el servidor. */
export function missingUrl(apiBase: string, token: string, orderId: string): string {
  return `${apiBase}/rep/${encodeURIComponent(token)}/orders/${encodeURIComponent(orderId)}/faltante`;
}

/** Parte 5: cierre del día. Solo con señal, como el código: no va a la cola. */
export function closeDayUrl(apiBase: string, token: string): string {
  return `${apiBase}/rep/${encodeURIComponent(token)}/close`;
}

/** Cuerpo del cierre: sin campos vacíos para que el servidor aplique sus reglas (efectivo y nota). */
export function closeDayBody(input: { cashDeclared: number | null; note: string | null; confirmPending: boolean }): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (input.cashDeclared !== null) body.cashDeclared = input.cashDeclared;
  const note = input.note?.trim();
  if (note) body.note = note;
  if (input.confirmPending) body.confirmPending = true;
  return body;
}

export function codeActionUrl(apiBase: string, token: string, action: CodeAction, orderId: string): string {
  const base = `${apiBase}/rep/${encodeURIComponent(token)}`;
  return action === "validar" ? `${base}/validar` : `${base}/orders/${encodeURIComponent(orderId)}/${action}`;
}

export async function postJson<T>(
  fetchImpl: FetchLike,
  url: string,
  key: string,
  body: Record<string, unknown> | null,
): Promise<PostOutcome<T>> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "Idempotency-Key": key, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, message: NEED_SIGNAL };
  }
  return readOutcome<T>(response);
}

/**
 * Entrega (código o liberada): multipart con los campos de texto y la foto, si va en el mismo envío. Solo con señal.
 * La foto que sube aparte usa el mismo envío; el depósito del efectivo también, con el archivo en `file`.
 */
export async function postForm<T>(
  fetchImpl: FetchLike,
  url: string,
  key: string,
  fields: Record<string, string>,
  photo: Blob | null,
  fileField: "photo" | "file" = "photo",
): Promise<PostOutcome<T>> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  if (photo) form.append(fileField, photo, fileField === "file" ? "comprobante.jpg" : "entrega.jpg");
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST", headers: { "Idempotency-Key": key }, body: form, cache: "no-store", signal: uploadSignal(),
    });
  } catch {
    return { ok: false, status: 0, message: NEED_SIGNAL };
  }
  return readOutcome<T>(response);
}

async function readOutcome<T>(response: Response): Promise<PostOutcome<T>> {
  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    // respuesta sin JSON
  }
  if (response.ok) return { ok: true, data: parsed as T };
  // El servidor ya manda el motivo en español (código errado, bloqueado, anulado…); se muestra tal cual.
  const raw = (parsed as { message?: unknown } | null)?.message;
  const text = typeof raw === "string" ? raw : Array.isArray(raw) && typeof raw[0] === "string" ? raw[0] : null;
  if (text && !/Exception$|^Internal server error$/i.test(text)) return { ok: false, status: response.status, message: text };
  if (response.status === 408 || response.status >= 500) return { ok: false, status: response.status, message: SERVER_DOWN };
  return { ok: false, status: response.status, message: GENERIC_REJECT };
}

const MAX_SIDE = 1600;
const QUALITY = 0.75;
/** Tope del servidor. */
const MAX_BYTES = 5 * 1024 * 1024;

type Drawable = { source: CanvasImageSource; width: number; height: number; release: () => void };

/** Lee la foto ya derecha (orientación del celular). Con HEIC, Safari no puede con createImageBitmap pero sí con <img>. */
async function readImage(file: File): Promise<Drawable> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => URL.revokeObjectURL(url) };
    } catch (problem) {
      URL.revokeObjectURL(url);
      throw problem;
    }
  }
}

/** Reduce la foto en el celular (máx. 1600 px, JPG 0,75) para que suba rápido con mala señal. */
export async function compressPhoto(file: File, maxSide = MAX_SIDE, quality = QUALITY): Promise<Blob> {
  try {
    const image = await readImage(file);
    try {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      context?.drawImage(image.source, 0, 0, canvas.width, canvas.height);
      const blob = context && (await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality)));
      if (blob) return blob;
    } finally {
      image.release();
    }
  } catch {
    // El navegador no pudo leerla: se intenta con el archivo original.
  }
  if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size > 0 && file.size <= MAX_BYTES) return file;
  throw new Error("No pudimos leer esta foto. Toma otra con «Tomar foto».");
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
