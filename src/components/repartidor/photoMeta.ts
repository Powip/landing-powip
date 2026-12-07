// Entrega validada: datos que acompañan cada foto (entrega, voucher, depósito). El servidor guarda además su propia
// hora y revisa que la foto no se haya usado antes. Lo que manda el celular se puede falsear (hora del teléfono, GPS
// simulado): la tienda lo ve como un indicio, no como prueba.

export interface PhotoMeta {
  /** Hora de la foto según el celular (ISO). Con la cámara es la hora de la toma; con la galería, la del archivo. */
  takenAt: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Precisión del GPS en metros. */
  accuracy: number | null;
}

const metas = new WeakMap<Blob, PhotoMeta>();

/** Asocia los datos a la foto ya comprimida, para enviarlos junto a ella sin cambiar las firmas existentes. */
export function rememberPhotoMeta(photo: Blob, meta: PhotoMeta): Blob {
  metas.set(photo, meta);
  return photo;
}

/** Campos de texto del multipart (`takenAt`, `latitude`, `longitude`, `accuracy`); vacío si la foto no tiene datos. */
export function photoMetaFields(photo: Blob | null | undefined): Record<string, string> {
  const meta = photo ? metas.get(photo) : undefined;
  if (!meta) return {};
  const fields: Record<string, string> = {};
  if (meta.takenAt) fields.takenAt = meta.takenAt;
  if (meta.latitude !== null && meta.longitude !== null) {
    fields.latitude = String(meta.latitude);
    fields.longitude = String(meta.longitude);
    if (meta.accuracy !== null) fields.accuracy = String(Math.round(meta.accuracy));
  }
  return fields;
}

/** Ubicación actual; null si el repartidor no da permiso, no hay GPS o tarda más de `timeoutMs`. */
export function currentPosition(timeoutMs = 6000): Promise<Pick<PhotoMeta, "latitude" | "longitude" | "accuracy"> | null> {
  const geo = typeof navigator !== "undefined" ? navigator.geolocation : undefined;
  if (!geo) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs + 500);
    geo.getCurrentPosition(
      (position) => {
        clearTimeout(timer);
        resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy });
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}

/** Hora del archivo y, si se pide, la ubicación del momento en que el repartidor eligió la foto. */
export async function readPhotoMeta(file: File, withLocation: boolean): Promise<PhotoMeta> {
  const takenAt = Number.isFinite(file.lastModified) && file.lastModified > 0 ? new Date(file.lastModified).toISOString() : null;
  const position = withLocation ? await currentPosition() : null;
  return { takenAt, latitude: position?.latitude ?? null, longitude: position?.longitude ?? null, accuracy: position?.accuracy ?? null };
}
