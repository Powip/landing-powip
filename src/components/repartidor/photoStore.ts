// Fotos que todavía no subieron. Van en IndexedDB (localStorage tiene ~5 MB y no alcanza para una ruta): así no se
// pierden si el navegador se cierra o el celular se queda sin señal.

export interface StoredPhoto {
  /** Id de la foto: viaja como Idempotency-Key, así un reintento no la duplica. */
  key: string;
  token: string;
  orderId: string;
  orderNumber: string;
  /** delivery: foto de una entrega · recojo: de lo que entrega el cliente · action: de un cobro o de un «No pude entregar» en cola. */
  kind: "delivery" | "recojo" | "action";
  blob: Blob;
  /** Hora y ubicación (`photoMetaFields`). */
  meta: Record<string, string>;
  /** false mientras el servidor no confirmó la entrega: si el pedido no quedó entregado, se descarta en silencio. */
  confirmed: boolean;
  createdAt: string;
}

export interface PhotoStore {
  put(photo: StoredPhoto): Promise<void>;
  list(token: string): Promise<StoredPhoto[]>;
  remove(key: string): Promise<void>;
}

const DB_NAME = "powip-rep";
const STORE = "photos";
/** El servidor acepta la foto hasta 7 días después; más vieja no sirve y no se guarda en el celular. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type Row = Omit<StoredPhoto, "blob"> & { bytes: ArrayBuffer; mime: string };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "key" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("blocked"));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Lanza si el navegador no deja guardar (modo privado, sin espacio): quien llama manda la foto junto con la entrega. */
export const devicePhotoStore: PhotoStore = {
  async put({ blob, ...photo }) {
    // Como bytes: algunos Safari no guardan un Blob en IndexedDB.
    const row: Row = { ...photo, bytes: await blob.arrayBuffer(), mime: blob.type || "image/jpeg" };
    await run("readwrite", (store) => store.put(row));
  },
  async list(token) {
    const rows = await run<Row[]>("readonly", (store) => store.getAll() as IDBRequest<Row[]>);
    const oldest = Date.now() - MAX_AGE_MS;
    const expired = rows.filter((row) => new Date(row.createdAt).getTime() < oldest);
    for (const row of expired) await run("readwrite", (store) => store.delete(row.key));
    return rows
      .filter((row) => row.token === token && !expired.includes(row))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(({ bytes, mime, ...photo }) => ({ ...photo, blob: new Blob([bytes], { type: mime }) }));
  },
  async remove(key) {
    await run("readwrite", (store) => store.delete(key));
  },
};
