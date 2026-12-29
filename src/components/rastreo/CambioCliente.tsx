"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

/** Lo que arma ms-ventas en `GET tracking/:orderNumber/cambio`: la página solo lo muestra. */
export interface CasoCliente {
  id: string;
  titulo: string;
  mensaje: string | null;
  llevamos: string[];
  entregas: string[];
  porAgencia: boolean;
  /** `monto` null: el cliente lo paga directo al courier. */
  envio: { paga: "negocio" | "cliente"; monto: number | null } | null;
  pago: { monto: number; hecho: boolean } | null;
  aFavor: { como: "saldo" | "devuelto" | "por_devolver"; monto: number } | null;
  faltaAceptar: boolean;
  enviarA: { agencia: string; nombre: string; documento: string; telefono: string; flete: "cliente" | "negocio" } | null;
  guia: { editable: boolean; /** Shalom ya lo tiene: solo falta la clave. */ pideClave: boolean; numero: string | null; codigo: string | null; conClave: boolean; conFoto: boolean; oficina: string | null; noEncontrada: boolean } | null;
  pasos: Array<{ texto: string; hecho: boolean }>;
}
export interface CambioDelLink {
  autorizado: boolean;
  hayCaso: boolean;
  puedeReportar: boolean;
  casos: CasoCliente[];
  productos: Array<{ id: string; nombre: string }>;
  t?: string | null;
}
type QuePaso = "falto" | "llego_otro" | "quiere_cambiar";
export interface Reporte { itemId: string; quePaso: QuePaso; comentario?: string }
export interface DatosGuia { guia?: string; codigo?: string; clave?: string }

export const QUE_PASO: Array<[QuePaso, string]> = [["falto", "No me llegó"], ["llego_otro", "Me llegó otro"], ["quiere_cambiar", "Quiero cambiarlo"]];
const FOTO_MAX = 5 * 1024 * 1024;
const tarjeta = "bg-white/5 backdrop-blur-lg rounded-3xl p-6 border border-white/10";
const campo = "mt-1 w-full rounded-xl bg-black/20 border border-white/10 px-4 py-3 text-white placeholder:text-white/30";
const principal = "w-full bg-gradient-to-r from-purple-500 to-pink-500 text-white font-bold py-3 rounded-2xl disabled:opacity-40";
const soles = (n: number) => `S/ ${n.toFixed(2)}`;

/** Qué falta para poder enviar el reporte; vacío si está listo. */
export const faltaReporte = (itemId: string, quePaso: string) => (!itemId ? "Elige el producto." : !quePaso ? "Elige qué pasó." : "");

/** Lo escrito en el formulario de la guía, sin lo vacío. Un texto si algo está mal. */
export function datosGuia(guia: string, codigo: string, clave: string): DatosGuia | string {
  const g = guia.replace(/\s/g, "");
  const c = codigo.replace(/\s/g, "").toUpperCase();
  if (g && !/^\d{6,20}$/.test(g)) return "El número de guía lleva solo números, 6 como mínimo.";
  if (c && !/^[A-Z0-9]{4,8}$/.test(c)) return "El código tiene de 4 a 8 letras y números.";
  if (clave && !/^\d{4}$/.test(clave)) return "La clave son 4 dígitos.";
  return { ...(g ? { guia: g } : {}), ...(c ? { codigo: c } : {}), ...(clave ? { clave } : {}) };
}

function Dato({ t, children }: { t: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 text-sm">
      <dt className="text-white/60">{t}</dt>
      <dd className="text-white font-medium text-right break-words min-w-0">{children}</dd>
    </div>
  );
}
const Error = ({ children }: { children: ReactNode }) => <p role="alert" className="text-red-300 text-sm">{children}</p>;

interface Acciones {
  ocupado: boolean;
  onAceptar: () => void;
  onGuia: (d: DatosGuia) => Promise<boolean>;
  onFoto: (f: File) => void;
}

export function CasoVista({ caso: c, ocupado, onAceptar, onGuia, onFoto }: { caso: CasoCliente } & Acciones) {
  return (
    <section data-testid="cambio-cliente" aria-label={c.titulo} className={`${tarjeta} space-y-4`}>
      <h3 className="text-white font-semibold">{c.titulo}</h3>
      {c.mensaje && <p className="text-white/80 text-sm">{c.mensaje}</p>}
      {c.llevamos.length > 0 && (
        <div className="text-sm">
          <p className="text-white/60">Te llevamos</p>
          {c.llevamos.map((x) => <p key={x} className="text-white font-medium">{x}</p>)}
        </div>
      )}
      {c.entregas.length > 0 && (
        <div className="text-sm">
          <p className="text-white/60">{c.porAgencia ? "Nos envías" : "Ten listo para entregar"}</p>
          {c.entregas.map((x) => <p key={x} className="text-white font-medium">{x}</p>)}
          <p className="text-white/60 text-xs mt-1">Tal como lo recibiste: sin uso, con etiqueta y empaque. Si no pasa la revisión, no hay cambio.</p>
        </div>
      )}
      {(c.envio || c.pago || c.aFavor) && (
        <dl className="space-y-2 border-t border-white/10 pt-4">
          {c.envio && <Dato t="Envío">{c.envio.paga === "negocio" ? "Lo pagamos nosotros" : c.envio.monto ? `${soles(c.envio.monto)}, a tu cargo` : "A tu cargo, al courier"}</Dato>}
          {c.pago && <Dato t={c.pago.hecho ? "Pagaste" : "Vas a pagar"}>{soles(c.pago.monto)}</Dato>}
          {c.aFavor && <Dato t={c.aFavor.como === "saldo" ? "Saldo para tu próxima compra" : c.aFavor.como === "devuelto" ? "Te devolvimos" : "Te devolveremos"}>{soles(c.aFavor.monto)}</Dato>}
        </dl>
      )}
      {c.faltaAceptar && (
        <div className="space-y-3 rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4">
          <p className="text-amber-200 text-sm">Para continuar necesitamos que aceptes estas condiciones.</p>
          <button type="button" disabled={ocupado} onClick={onAceptar} className={principal}>{ocupado ? "Guardando..." : "Acepto y continuamos"}</button>
        </div>
      )}
      {c.enviarA && (
        <div className="space-y-2 border-t border-white/10 pt-4">
          <p className="text-white font-semibold text-sm">Envíalo por Shalom a estos datos</p>
          <dl className="space-y-2">
            <Dato t="Agencia">{c.enviarA.agencia}</Dato>
            <Dato t="A nombre de">{c.enviarA.nombre}</Dato>
            <Dato t={c.enviarA.documento.length === 11 ? "RUC" : "DNI"}>{c.enviarA.documento}</Dato>
            <Dato t="Teléfono">{c.enviarA.telefono}</Dato>
            <Dato t="Flete">{c.enviarA.flete === "cliente" ? "Envío pagado" : "Por pagar en destino"}</Dato>
          </dl>
        </div>
      )}
      {c.guia && (c.guia.editable || c.guia.pideClave) && <GuiaForm guia={c.guia} ocupado={ocupado} onGuia={onGuia} onFoto={onFoto} />}
      {c.guia && !c.guia.editable && c.guia.numero && <p className="text-white/80 text-sm">Registraste la guía {c.guia.numero}.</p>}
      {c.pasos.length > 0 && (
        <ol aria-label="Avance" className="space-y-2 border-t border-white/10 pt-4 text-sm">
          {c.pasos.map((p) => (
            <li key={p.texto} className={p.hecho ? "text-white" : "text-white/50"}>
              <span aria-hidden="true">{p.hecho ? "✓" : "○"}</span> {p.texto}{!p.hecho && <span className="sr-only"> (pendiente)</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function GuiaForm({ guia: g, ocupado, onGuia, onFoto }: { guia: NonNullable<CasoCliente["guia"]> } & Pick<Acciones, "ocupado" | "onGuia" | "onFoto">) {
  const [numero, setNumero] = useState(g.numero ?? "");
  const [codigo, setCodigo] = useState(g.codigo ?? "");
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const d = g.pideClave ? datosGuia("", "", clave) : datosGuia(numero, codigo, clave);
    if (typeof d === "string") return setError(d);
    if (!Object.keys(d).length) return setError("Escribe al menos un dato de tu guía.");
    setError("");
    if (await onGuia(d)) setClave("");
  };
  if (g.pideClave) return (
    <form onSubmit={(e) => void enviar(e)} className="space-y-3 border-t border-white/10 pt-4 text-sm">
      <p className="text-white/80">Nos falta la clave de tu envío para poder recogerlo.</p>
      <label className="block text-white/70">Clave (4 dígitos)
        <input inputMode="numeric" autoComplete="off" maxLength={4} value={clave} onChange={(e) => setClave(e.target.value.replace(/\D/g, ""))} className={campo} />
      </label>
      {error && <Error>{error}</Error>}
      <button type="submit" disabled={ocupado || clave.length !== 4} className={principal}>{ocupado ? "Guardando..." : "Guardar"}</button>
    </form>
  );
  return (
    <form onSubmit={(e) => void enviar(e)} className="space-y-3 border-t border-white/10 pt-4 text-sm">
      <p className="text-white/80">Cuando dejes el producto en la agencia, registra aquí los datos de tu guía.</p>
      {g.noEncontrada && <Error>Shalom no encuentra esa guía con ese código. Revisa los datos en la foto de la guía.</Error>}
      <label className="block text-white/70">Nro tracking (número de guía)
        <input inputMode="numeric" autoComplete="off" maxLength={24} placeholder="Ej.: 96120001" value={numero} onChange={(e) => setNumero(e.target.value)} className={campo} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-white/70">Código
          <input autoComplete="off" autoCapitalize="characters" maxLength={10} placeholder="Ej.: K7RT" value={codigo} onChange={(e) => setCodigo(e.target.value)} className={campo} />
        </label>
        <label className="block text-white/70">Clave (4 dígitos)
          <input inputMode="numeric" autoComplete="off" maxLength={4} placeholder={g.conClave ? "Guardada" : ""} value={clave} onChange={(e) => setClave(e.target.value.replace(/\D/g, ""))} className={campo} />
        </label>
      </div>
      {g.oficina && <p className="text-white/70">Oficina de destino: {g.oficina}</p>}
      <label className={`block cursor-pointer rounded-xl border border-dashed border-white/20 px-4 py-3 text-center text-white/80 focus-within:ring-2 focus-within:ring-purple-400 ${ocupado ? "opacity-40" : ""}`}>
        {g.conFoto ? "✓ Foto de la guía adjunta" : "Adjuntar foto de la guía"}
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={ocupado} className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > FOTO_MAX) return setError("La foto pesa más de 5 MB. Prueba con otra.");
            setError("");
            onFoto(f);
          }} />
      </label>
      <p className="text-white/50 text-xs">Guarda lo que tengas. Con los tres datos, POWIP consulta a Shalom y avisa cuando llegue.</p>
      {error && <Error>{error}</Error>}
      <button type="submit" disabled={ocupado} className={principal}>{ocupado ? "Guardando..." : "Guardar"}</button>
    </form>
  );
}

export function ReporteForm({ productos, ocupado, onEnviar }: { productos: CambioDelLink["productos"]; ocupado: boolean; onEnviar: (r: Reporte) => void }) {
  const unico = productos.length === 1;
  const [itemId, setItemId] = useState(unico ? productos[0].id : "");
  const [quePaso, setQuePaso] = useState<QuePaso | "">("");
  const [comentario, setComentario] = useState("");
  const falta = faltaReporte(itemId, quePaso);
  const opcion = (activa: boolean) => `block cursor-pointer rounded-xl border px-4 py-3 text-sm text-white focus-within:ring-2 focus-within:ring-purple-400 ${activa ? "border-purple-400 bg-purple-500/20" : "border-white/10 bg-black/20"}`;
  return (
    <form data-testid="reporte-cliente" className={`${tarjeta} space-y-4`}
      onSubmit={(e) => { e.preventDefault(); if (!falta && quePaso) onEnviar({ itemId, quePaso, ...(comentario.trim() ? { comentario: comentario.trim() } : {}) }); }}>
      {!unico && (
        <fieldset className="space-y-2">
          <legend className="text-white font-semibold mb-2">1. ¿Con cuál producto?</legend>
          {productos.map((p) => (
            <label key={p.id} className={opcion(itemId === p.id)}>
              <input type="radio" name="producto" className="sr-only" checked={itemId === p.id} onChange={() => setItemId(p.id)} />{p.nombre}
            </label>
          ))}
        </fieldset>
      )}
      <fieldset className="space-y-2">
        <legend className="text-white font-semibold mb-2">{unico ? "¿Qué pasó con tu pedido?" : "2. ¿Qué pasó?"}</legend>
        {unico && <p className="text-white/60 text-sm">{productos[0].nombre}</p>}
        {QUE_PASO.map(([v, texto]) => (
          <label key={v} className={opcion(quePaso === v)}>
            <input type="radio" name="que-paso" className="sr-only" checked={quePaso === v} onChange={() => setQuePaso(v)} />{texto}
          </label>
        ))}
      </fieldset>
      <textarea aria-label="Cuéntanos qué pasó" placeholder="Cuéntanos qué pasó" maxLength={500} rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)} className={campo} />
      <button type="submit" disabled={ocupado || !!falta} className={principal}>{ocupado ? "Enviando..." : "Enviar reporte"}</button>
      {falta && <p className="text-white/60 text-sm">{falta}</p>}
    </form>
  );
}

function PideDigitos({ titulo, onDigitos }: { titulo: string; onDigitos: (p: string) => void }) {
  const [digitos, setDigitos] = useState("");
  return (
    <form data-testid="cambio-digitos" className={`${tarjeta} space-y-3`} onSubmit={(e) => { e.preventDefault(); if (digitos.length === 4) onDigitos(digitos); }}>
      <h3 className="text-white font-semibold">{titulo}</h3>
      <p className="text-white/60 text-sm">Escribe los últimos 4 dígitos del celular con el que hiciste el pedido.</p>
      <div className="flex gap-2">
        <input inputMode="numeric" autoComplete="off" maxLength={4} aria-label="Últimos 4 dígitos del celular" value={digitos} onChange={(e) => setDigitos(e.target.value.replace(/\D/g, ""))}
          className="flex-1 min-w-0 bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-white font-mono tracking-[0.4em] text-center" />
        <button type="submit" disabled={digitos.length !== 4} className="bg-amber-400 text-slate-900 font-semibold rounded-xl px-5 py-3 disabled:opacity-40">Continuar</button>
      </div>
    </form>
  );
}

/**
 * FEAT-44 T6: el faltante, cambio o devolución del pedido, y «¿Un problema con tu pedido?». Pide el token del link o
 * los 4 dígitos; con los dígitos el servidor devuelve el token, porque valen pocas veces por hora.
 */
export default function CambioCliente({ orderNumber, apiBase, trackingToken, phoneLast4, onToken }: {
  orderNumber: string; apiBase: string | undefined; trackingToken: string;
  /** Los 4 dígitos, si la página ya comprobó que son los del pedido. */
  phoneLast4: string;
  /** La página deja de usar los dígitos: valen pocas veces por hora. */
  onToken: (t: string) => void;
}) {
  const [data, setData] = useState<CambioDelLink | null>(null);
  const [token, setToken] = useState(trackingToken);
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const base = apiBase ? `${apiBase}/tracking/${encodeURIComponent(orderNumber)}` : "";
  // Una respuesta vieja nunca pisa a la de una acción posterior.
  const vuelta = useRef(0);

  const ver = useCallback(async (cred: { t?: string; p?: string }, avisar = false): Promise<string | null> => {
    if (!base) return null;
    const mia = ++vuelta.current;
    const q = cred.t ? `?t=${encodeURIComponent(cred.t)}` : cred.p ? `?p=${cred.p}` : "";
    try {
      const res = await fetch(`${base}/cambio${q}`, { cache: "no-store" });
      if (mia !== vuelta.current) return null;
      if (!res.ok) {
        if (avisar) setError(res.status === 429 ? "Demasiados intentos. Espera unos minutos." : res.status === 403 ? "Esos dígitos no coinciden. Revisa e intenta de nuevo." : "No pudimos cargar tu solicitud. Intenta de nuevo.");
        // Un token viejo o mal copiado: queda la vista sin credencial, que pide los 4 dígitos.
        else if (res.status === 403 && cred.t) { setToken(""); }
        return null;
      }
      const json = (await res.json()) as CambioDelLink;
      if (mia !== vuelta.current) return null;
      if (avisar) setError("");
      setData(json);
      if (json.t) setToken(json.t);
      return json.t ?? null;
    } catch {
      if (avisar && mia === vuelta.current) setError("Error de conexión. Intenta de nuevo.");
      return null;
    }
  }, [base]);

  useEffect(() => { void ver(token ? { t: token } : {}); }, [ver, token]);
  // Ya los escribió en la página para ver su clave.
  useEffect(() => { if (!token && /^\d{4}$/.test(phoneLast4)) void ver({ p: phoneLast4 }).then((t) => { if (t) onToken(t); }); }, [ver, token, phoneLast4, onToken]);

  // Con un caso a la vista, se mantiene al día sin pisar lo que se está guardando.
  const seguir = !!token && !!data?.casos.length && !ocupado;
  useEffect(() => {
    if (!seguir) return;
    const id = setInterval(() => { if (!document.hidden) void ver({ t: token }); }, 60_000);
    return () => clearInterval(id);
  }, [seguir, token, ver]);

  const mandar = async (ruta: string, cuerpo: object | FormData): Promise<boolean> => {
    if (!base || !token || ocupado) return false;
    const mia = ++vuelta.current;
    setOcupado(true);
    setError("");
    try {
      const archivo = cuerpo instanceof FormData;
      if (archivo) cuerpo.append("t", token);
      const res = await fetch(`${base}/${ruta}`, archivo
        ? { method: "POST", body: cuerpo }
        : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...cuerpo, t: token }) });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        const propio = [403, 409, 422].includes(res.status) && typeof json?.message === "string" ? json.message : "";
        setError(res.status === 429 ? "Demasiados intentos. Espera unos minutos." : res.status === 413 ? "La foto pesa más de 5 MB. Prueba con otra." : propio || "No pudimos guardarlo. Intenta de nuevo.");
        // La tienda lo cambió mientras tanto: se muestra cómo quedó, con el aviso.
        if (res.status === 409) void ver({ t: token });
        return false;
      }
      if (mia === vuelta.current && json) setData(json as CambioDelLink);
      return true;
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
      return false;
    } finally {
      setOcupado(false);
    }
  };

  if (!data || (!data.hayCaso && !data.puedeReportar)) return null;
  const foto = (casoId: string, f: File) => { const cuerpo = new FormData(); cuerpo.append("casoId", casoId); cuerpo.append("foto", f); void mandar("cambio/foto", cuerpo); };
  const pideDigitos = !data.autorizado;
  return (
    <>
      {pideDigitos && (data.hayCaso || abierto) && (
        <PideDigitos titulo={data.hayCaso ? "Tienes una solicitud en este pedido" : "¿Un problema con tu pedido?"} onDigitos={(p) => void ver({ p }, true)} />
      )}
      {data.casos.map((c) => (
        <CasoVista key={`${c.id}|${c.guia?.numero ?? ""}|${c.guia?.codigo ?? ""}`} caso={c} ocupado={ocupado}
          onAceptar={() => void mandar("cambio/aceptar", { casoId: c.id })} onGuia={(d) => mandar("cambio/guia", { ...d, casoId: c.id })} onFoto={(f) => foto(c.id, f)} />
      ))}
      {!pideDigitos && data.puedeReportar && abierto && (
        <ReporteForm productos={data.productos} ocupado={ocupado} onEnviar={(r) => void mandar("reporte", r).then((ok) => { if (ok) setAbierto(false); })} />
      )}
      {error && <Error>{error}</Error>}
      {data.puedeReportar && !abierto && (
        <p className="text-center">
          <button type="button" onClick={() => setAbierto(true)} className="text-white/60 text-sm underline underline-offset-4 py-2">¿Un problema con tu pedido?</button>
        </p>
      )}
    </>
  );
}
