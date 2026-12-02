import type { QueuedAction } from "./offline";

// Envío de acciones del repartidor a ms-ventas. Cada acción lleva su Idempotency-Key: si el celular la manda dos
// veces (sin señal, doble toque), el servidor devuelve la primera respuesta sin repetir el cambio.

export type SendOutcome =
  | { kind: "sent" }
  /** Sin señal o servidor caído: queda en cola y se reintenta. */
  | { kind: "retry" }
  /** El servidor la rechazó (motivo inválido, link anulado…): no se reintenta. */
  | { kind: "rejected"; message: string };

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const GENERIC_REJECT = "No se pudo registrar. Intenta de nuevo.";

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(",", 2);
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? "image/jpeg";
  const bytes = atob(body ?? "");
  const array = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) array[i] = bytes.charCodeAt(i);
  return new Blob([array], { type: mime });
}

export function actionUrl(apiBase: string, token: string, action: QueuedAction): string {
  return `${apiBase}/rep/${encodeURIComponent(token)}/orders/${encodeURIComponent(action.orderId)}/failed`;
}

export function actionBody(action: QueuedAction): FormData {
  const form = new FormData();
  form.append("reason", action.reason);
  if (action.note) form.append("note", action.note);
  if (action.photo) form.append("photo", dataUrlToBlob(action.photo), "foto.jpg");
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
      headers: { "Idempotency-Key": action.key },
      body: actionBody(action),
      cache: "no-store",
    });
  } catch {
    return { kind: "retry" };
  }
  if (response.ok) return { kind: "sent" };
  if (response.status >= 500 || response.status === 429 || response.status === 408) return { kind: "retry" };
  let message = GENERIC_REJECT;
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string" && !/Exception$/.test(body.message)) message = body.message;
    else if (Array.isArray(body.message) && typeof body.message[0] === "string") message = body.message[0];
  } catch {
    // respuesta sin JSON
  }
  return { kind: "rejected", message };
}

/** Reduce la foto en el celular (máx. 1600 px, JPG 0,8) para que suba rápido con mala señal. */
export async function compressPhoto(file: File, maxSide = 1600, quality = 0.8): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob) return blob;
  } catch {
    // El navegador no pudo leerla (p. ej. HEIC): se intenta con el archivo original.
  }
  if (/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  throw new Error("Usa una foto JPG o PNG.");
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
