"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  Package,
  CheckCircle2,
  Truck,
  MapPin,
  Clock,
  AlertCircle,
  ShoppingBag,
  Send,
  Lock,
  Download,
  ShieldCheck,
  KeyRound,
} from "lucide-react";
import type { TrackingData, UpsellOffer } from "@/components/rastreo/types";
import { resolveClientState } from "@/components/rastreo/clientState";
import {
  getPrivateDeliveryCode,
  getVisibleDeliveryCode,
  hasConfirmedFullPayment,
  shouldHintPrivateCode,
  shouldStopTrackingPolling,
} from "@/components/rastreo/deliveryCode";
import { reviewAmounts, totalBreakdown } from "@/components/rastreo/amounts";
import { brandCssVars, brandInitials, readTrackingBrand } from "@/components/rastreo/brand";
import AgencyPicker from "@/components/rastreo/AgencyPicker";
import YapePanel from "@/components/rastreo/YapePanel";
import ReceiptConfirm from "@/components/rastreo/ReceiptConfirm";
import UpsellList from "@/components/rastreo/UpsellList";
import RecompraFlow from "@/components/rastreo/RecompraFlow";
import { usePollingResource } from "@/lib/usePollingResource";

/** Fecha del último estado de Shalom en hora de Lima, p. ej. «20 nov., 10:05». */
function formatShalomStatusAt(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("es-PE", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Lima",
  }).format(date);
}

/* -----------------------------------------
   Status Color/Icon Helpers
----------------------------------------- */

const getStatusColor = (status: string) => {
  switch (status) {
    case "PENDIENTE":
      return "text-amber-500";
    case "PREPARADO":
    case "ASIGNADO_A_GUIA":
      return "text-blue-500";
    case "EN_ENVIO":
      return "text-purple-500";
    case "ENTREGADO":
      return "text-green-500";
    case "ANULADO":
      return "text-red-500";
    default:
      return "text-gray-500";
  }
};

const getStatusLabel = (status: string) => {
  switch (status) {
    case "PENDIENTE":
      return "Pedido Recibido";
    case "PREPARADO":
    case "ASIGNADO_A_GUIA":
      return "En Preparación";
    case "LLAMADO":
      return "Contactándote";
    case "EN_ENVIO":
    case "DESPACHADO":
      return "En Camino";
    case "ENTREGADO":
      return "Entregado";
    case "ANULADO":
      return "Anulado";
    default:
      // Nunca mostrar el código interno del estado al cliente.
      return "Pedido en proceso";
  }
};

/* -----------------------------------------
   Page Component
----------------------------------------- */

/** Query del rastreo: `k` (código de entrega) y `t` (token del link que libera la clave de envío). */
function trackingQuery(
  accessKey: string,
  trackingToken: string,
  identity?: string | null,
  phoneLast4?: string | null,
): string {
  const parts: string[] = [];
  if (accessKey) parts.push(`k=${encodeURIComponent(accessKey)}`);
  if (trackingToken) {
    parts.push(`t=${trackingToken}`);
    // Cuenta Powip firmada por el frontend: solo viaja junto con el token del link.
    if (identity) parts.push(`w=${encodeURIComponent(identity)}`);
  } else if (phoneLast4 && /^\d{4}$/.test(phoneLast4)) {
    // Link enviado antes del token: los últimos 4 dígitos del celular del pedido liberan la clave (solo si está pagado).
    parts.push(`p=${phoneLast4}`);
  }
  return parts.length ? `?${parts.join("&")}` : "";
}

export default function RastreoPage() {
  const params = useParams();
  const orderNumber = params.orderNumber as string;
  // Llave privada del cliente (?k=): solo con ella el servidor manda el código de entrega.
  const accessKey = useSearchParams()?.get("k")?.trim() || "";

  // Token secreto del link del cliente (?t=): sin él el API no devuelve la clave de envío.
  const rawToken = useSearchParams()?.get("t") ?? "";
  const trackingToken = /^[A-Za-z0-9_-]{1,128}$/.test(rawToken) ? rawToken : "";
  const appUrl = process.env.NEXT_PUBLIC_FRONTEND_URL;
  // Afirmación firmada de la cuenta Powip con sesión en este navegador (solo para el registro de visitas del dueño).
  // Con token y URL de la app, la primera consulta espera a whoami para llevar la identidad; sin ellos no hay nada que esperar.
  const needsIdentity = Boolean(trackingToken && appUrl);
  const [identity, setIdentity] = useState("");
  const [phoneLast4, setPhoneLast4] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [identityReady, setIdentityReady] = useState(!needsIdentity);
  useEffect(() => {
    if (!needsIdentity || !appUrl) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    fetch(`${appUrl.replace(/[/]+$/, "")}/api/auth/whoami`, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (!cancelled && typeof body?.w === "string" && body.w.length <= 1024) setIdentity(body.w);
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timer);
        if (!cancelled) setIdentityReady(true);
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [needsIdentity, appUrl]);

  // Anulado es terminal; entregado con deuda sigue consultando el pago.
  const {
    data,
    loading,
    error,
    refetch: refetchTracking,
  } = usePollingResource<TrackingData>({
    url:
      orderNumber && identityReady
        ? `${process.env.NEXT_PUBLIC_API_VENTAS}/tracking/${orderNumber}${trackingQuery(accessKey, trackingToken, identity, phoneLast4)}`
        : null,
    intervalMs: 30000,
    cache: "no-store",
    discardDataOnError: true,
    notFoundMessage: "Pedido no encontrado",
    genericErrorMessage: "Error al cargar el pedido",
    shouldStopPolling: shouldStopTrackingPolling,
  });
  const fetchTracking = useCallback(() => refetchTracking(), [refetchTracking]);

  // Ofertas de upsell — fetch independiente del polling de tracking (no
  // cambian tan seguido). Si falla, no rompe la página: el upsell es un
  // extra, no el flujo principal.
  const [upsellOffers, setUpsellOffers] = useState<UpsellOffer[]>([]);
  useEffect(() => {
    if (!orderNumber) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${process.env.NEXT_PUBLIC_API_VENTAS}/tracking/${orderNumber}/upsell`,
        );
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled) {
          setUpsellOffers(Array.isArray(json) ? json : (json?.ofertas ?? []));
        }
      } catch {
        // silencioso a propósito, ver comentario arriba
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orderNumber]);

  const handleUpsellAdded = (offerId: string) => {
    setUpsellOffers((prev) => prev.filter((o) => o.id !== offerId));
    fetchTracking();
  };

  const [payingMp, setPayingMp] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [mpUnavailable, setMpUnavailable] = useState(false);
  const [showYapePanel, setShowYapePanel] = useState(false);
  // Pestaña de pago en línea cuando la tienda tiene Mercado Pago y Yape a la vez.
  const [payTab, setPayTab] = useState<"mp" | "yape">("mp");
  const paymentRequest = useRef<AbortController | null>(null);
  const canPayWithMp = data?.paymentCapabilities?.mercadoPago === true && !mpUnavailable;

  useEffect(() => {
    setPayingMp(false);
    setMpUnavailable(false);
    setPaymentError(null);
    return () => {
      paymentRequest.current?.abort();
      paymentRequest.current = null;
    };
  }, [orderNumber]);

  // Do not call the preference route until the backend advertises support.
  const handlePayWithMp = async () => {
    if (!canPayWithMp || paymentRequest.current || error || !data || resolveClientState(data) !== "deuda") return;
    const request = new AbortController();
    paymentRequest.current = request;
    const isCurrentRequest = () => paymentRequest.current === request && !request.signal.aborted;
    setPaymentError(null);
    setPayingMp(true);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/tracking/${orderNumber}/mp/preferencia`,
        { method: "POST", signal: request.signal },
      );
      if (!isCurrentRequest()) return;

      if (res.status === 404 || res.status === 405 || res.status === 501) {
        setMpUnavailable(true);
        return;
      }

      if (!res.ok) {
        setPaymentError("No pudimos iniciar el pago. Intenta de nuevo.");
        return;
      }

      const json = await res.json();
      if (!isCurrentRequest()) return;
      if (!json?.initPoint) {
        setPaymentError("No pudimos iniciar el pago. Intenta de nuevo.");
        return;
      }

      window.location.href = json.initPoint;
    } catch {
      if (isCurrentRequest()) setPaymentError("Error de conexión al iniciar el pago.");
    } finally {
      if (isCurrentRequest()) {
        paymentRequest.current = null;
        setPayingMp(false);
      }
    }
  };

  const [confirmingReceipt, setConfirmingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const handleConfirmReceipt = async () => {
    setReceiptError(null);
    setConfirmingReceipt(true);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_VENTAS}/tracking/${orderNumber}/confirmar-recepcion`,
        { method: "POST" },
      );
      if (!res.ok) {
        setReceiptError("No pudimos confirmar la recepción. Intenta de nuevo.");
        return;
      }
      await fetchTracking();
    } catch {
      setReceiptError("Error de conexión al confirmar.");
    } finally {
      setConfirmingReceipt(false);
    }
  };

  /* Loading State */
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-purple-500 border-t-transparent mx-auto mb-4"></div>
          <p className="text-white/70">Cargando tu pedido...</p>
        </div>
      </div>
    );
  }

  /* Error State */
  if (error || !data) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center p-4">
        <div className="text-center bg-white/10 backdrop-blur-lg rounded-3xl p-8 max-w-md w-full border border-white/20">
          <div className="w-16 h-16 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="h-8 w-8 text-red-400" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">
            Pedido no encontrado
          </h1>
          <p className="text-white/60">
            No pudimos encontrar el pedido{" "}
            <span className="font-mono text-purple-300">{orderNumber}</span>
          </p>
          <p className="text-white/40 text-sm mt-4">
            Verifica que el número de pedido sea correcto
          </p>
        </div>
      </div>
    );
  }

  const clientState = resolveClientState(data);
  // Marca de la empresa (solo aspecto). Sin marca el rastreo se ve igual que siempre.
  const brand = readTrackingBrand(data.brand);
  const brandName = brand ? brand.displayName || data.businessName || "" : "";
  const isDelivered = clientState === "cobrado";
  const isCancelled = clientState === "anulado";
  const deliveryCode = getVisibleDeliveryCode(data);
  const { inReview, due } = reviewAmounts(data);
  const privateCode = getPrivateDeliveryCode(data);
  const hintPrivateCode = shouldHintPrivateCode(data);
  // Shalom manda su agencia en shalomDestinationAgency; Olva (y el resto) en shippingOffice.
  const pickupAgency =
    data.shippingInfo?.shalomDestinationAgency || data.shippingInfo?.shippingOffice || null;
  // La clave de agencia espera el pago total; el código privado de Powip no (en COD se paga al recibir).
  const deliveryCodeBlocked = !isCancelled && !privateCode && !hasConfirmedFullPayment(data) &&
    Boolean(data.shippingInfo);
  // Link sin token de un pedido pagado: el servidor avisa que hay clave y pide los últimos 4 dígitos del celular.
  const keyLocked = !isCancelled && !deliveryCode && data.shippingInfo?.shippingKeyLocked === true;
  const upsellAntes = upsellOffers.filter((o) => o.showWhen === "antes" || o.showWhen === "ambos");
  const upsellDespues = upsellOffers.filter((o) => o.showWhen === "despues" || o.showWhen === "ambos");
  const customerAddress = [data.customer.district, data.customer.city, data.customer.province]
    .filter(Boolean)
    .join(", ") || "Tu dirección registrada";
  const phoneDigits = data.businessPhone?.replace(/\D/g, "") || "";
  const businessPhone = /^\d{7,15}$/.test(phoneDigits)
    ? `${data.businessPhone?.trim().startsWith("+") ? "+" : ""}${phoneDigits}`
    : null;
  // Mercado Pago no reemplaza a Yape: si la tienda tiene ambos, el cliente elige.
  const hasYapeDirect = Boolean(data.yapeDirectoEnabled && data.yapeDirectNumber);
  const showPayTabs = canPayWithMp && hasYapeDirect;
  const activePayTab = showPayTabs ? payTab : "mp";
  const mpInReview =
    typeof data.mercadoPagoInReview === "number" && data.mercadoPagoInReview > 0
      ? data.mercadoPagoInReview
      : null;

  return (
    <div
      className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900"
      data-rastreo-brand={brand?.theme}
      style={brand ? (brandCssVars(brand) as CSSProperties) : undefined}
    >
      {/* Header */}
      <header className="bg-black/20 backdrop-blur-lg border-b border-white/10">
        <div className="max-w-2xl mx-auto px-4 py-4 flex items-center justify-between gap-3">
          {brand ? (
            <div className="flex items-center gap-3 min-w-0">
              {brand.logoUrl ? (
                // Logo firmado del storage privado (vence): no pasa por el optimizador de imágenes.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={brand.logoUrl}
                  alt={brandName ? `Logo de ${brandName}` : "Logo de la tienda"}
                  className="h-10 w-10 rounded-xl object-contain bg-white/10 flex-shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="h-10 w-10 rounded-xl bg-purple-500 flex items-center justify-center font-bold text-sm text-white flex-shrink-0"
                >
                  {brandInitials(brandName) || <Package className="h-5 w-5" />}
                </span>
              )}
              <div className="min-w-0">
                {brandName && <p className="font-semibold text-white truncate">{brandName}</p>}
                <p className="text-xs text-white/60">Seguimiento de pedido</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Package className="h-6 w-6 text-purple-400" />
              <span className="font-semibold text-white">
                Seguimiento de Pedido
              </span>
            </div>
          )}
          <span className="text-sm font-mono text-purple-300 bg-purple-500/20 px-3 py-1 rounded-full">
            {data.orderNumber}
          </span>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        {/* Status Card */}
        <div
          className={`rounded-3xl p-6 ${isCancelled
              ? "bg-gradient-to-r from-red-500/20 to-red-600/20 border border-red-500/30"
              : isDelivered
                ? "bg-gradient-to-r from-green-500/20 to-emerald-600/20 border border-green-500/30"
                : "bg-gradient-to-r from-purple-500/20 to-pink-500/20 border border-purple-500/30"
            }`}
        >
          <div className="flex items-center gap-4">
            <div
              className={`w-16 h-16 rounded-2xl flex items-center justify-center ${isCancelled
                  ? "bg-red-500/30"
                  : isDelivered
                    ? "bg-green-500/30"
                    : "bg-purple-500/30"
                }`}
            >
              {isCancelled ? (
                <AlertCircle className="h-8 w-8 text-red-400" />
              ) : isDelivered ? (
                <CheckCircle2 className="h-8 w-8 text-green-400" />
              ) : (
                <Truck className="h-8 w-8 text-purple-400 animate-pulse" />
              )}
            </div>
            <div>
              <p className="text-white/60 text-sm">Estado actual</p>
              <h2
                className={`text-2xl font-bold ${getStatusColor(data.status)}`}
              >
                {getStatusLabel(data.status)}
              </h2>
            </div>
          </div>
        </div>

        {/* Timeline */}
        {!isCancelled && (
          <div className="bg-white/5 backdrop-blur-lg rounded-3xl p-6 border border-white/10">
            <h3 className="text-white font-semibold mb-6 flex items-center gap-2">
              <Clock className="h-5 w-5 text-purple-400" />
              Progreso del pedido
            </h3>
            <div className="relative">
              {/* Progress Line */}
              <div className="absolute left-[18px] top-2 bottom-2 w-0.5 bg-white/10"></div>
              <div
                className="absolute left-[18px] top-2 w-0.5 bg-gradient-to-b from-purple-500 to-pink-500 transition-all duration-500"
                style={{
                  height: `${(data.timeline.filter((t) => t.completed || t.current)
                      .length /
                      data.timeline.length) *
                    100
                    }%`,
                }}
              ></div>

              {/* Timeline Items */}
              <div className="space-y-6">
                {data.timeline.map((item, index) => (
                  <div
                    key={item.step}
                    className="flex items-center gap-4 relative"
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center z-10 transition-all ${item.completed
                          ? "bg-gradient-to-r from-purple-500 to-pink-500"
                          : item.current
                            ? "bg-gradient-to-r from-purple-500 to-pink-500 ring-4 ring-purple-500/30 animate-pulse"
                            : "bg-white/10 border border-white/20"
                        }`}
                    >
                      {item.completed ? (
                        <CheckCircle2 className="h-5 w-5 text-white" />
                      ) : (
                        <span className="text-sm font-medium text-white/60">
                          {index + 1}
                        </span>
                      )}
                    </div>
                    <div>
                      <p
                        className={`font-medium ${item.completed || item.current
                            ? "text-white"
                            : "text-white/40"
                          }`}
                      >
                        {item.label}
                      </p>
                      {item.detail && (
                        <p className="text-sm text-white/60">{item.detail}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Customer Info */}
        <div className="bg-white/5 backdrop-blur-lg rounded-3xl p-6 border border-white/10">
          <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
            <MapPin className="h-5 w-5 text-purple-400" />
            Información de entrega
          </h3>
          <div className="space-y-3">
            <div>
              <p className="text-white/50 text-sm">Cliente</p>
              <p className="text-white font-medium">{data.customer.fullName}</p>
            </div>
            {(data.customer.district ||
              data.customer.city ||
              data.customer.province) && (
                <div>
                  <p className="text-white/50 text-sm">Ubicación</p>
                  <p className="text-white">
                    {[
                      data.customer.district,
                      data.customer.city,
                      data.customer.province,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
              )}
            <div>
              <p className="text-white/50 text-sm">Tipo de entrega</p>
              <p className="text-white capitalize">
                {data.deliveryType.replace("_", " ").toLowerCase()}
              </p>
            </div>
            {/* Courier asignado */}
            {data.courier && (
              <div>
                <p className="text-white/50 text-sm">Courier asignado</p>
                <p className="text-white font-medium">{data.courier}</p>
              </div>
            )}
          </div>
        </div>

        {/* Sección de Envío con Shalom */}
        {data.shippingInfo && (
          <div className="bg-gradient-to-r from-blue-500/10 to-cyan-500/10 backdrop-blur-lg rounded-3xl p-6 border border-blue-500/30">
            <h3 className="text-white font-semibold mb-1 flex items-center gap-2">
              <Send className="h-5 w-5 text-blue-400" />
              {data.status === "EN_ENVIO" || data.status === "ENTREGADO"
                ? "Tu pedido fue despachado"
                : "Tu pedido tiene guía de envío"}
            </h3>
            <p className="text-white/50 text-xs mb-5">
              {data.status === "EN_ENVIO" || data.status === "ENTREGADO"
                ? `${data.courier || "Courier"} ya tiene tu paquete en camino`
                : "Te avisaremos por WhatsApp cuando salga a despacho"}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Último estado en Shalom */}
              {data.shippingInfo.shalomStatusLabel && (
                <div className="bg-white/5 rounded-2xl p-4 sm:col-span-2">
                  <p className="text-white/50 text-xs mb-1">Estado en Shalom</p>
                  <p className="text-white font-semibold text-lg">
                    {data.shippingInfo.shalomStatusLabel}
                  </p>
                  {formatShalomStatusAt(data.shippingInfo.shalomStatusAt) && (
                    <p className="text-white/30 text-[10px] mt-1">
                      Actualizado el {formatShalomStatusAt(data.shippingInfo.shalomStatusAt)}
                    </p>
                  )}
                </div>
              )}

              {/* Nro guía con link */}
              {data.shippingInfo.externalTrackingNumber && (
                <div className="bg-white/5 rounded-2xl p-4">
                  <p className="text-white/50 text-xs mb-1">Número de guía</p>
                  {data.shippingInfo.trackingUrl ? (
                    <a
                      href={data.shippingInfo.trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-300 font-mono font-bold text-lg hover:text-blue-200 underline underline-offset-2"
                    >
                      {data.shippingInfo.externalTrackingNumber}
                    </a>
                  ) : (
                    <p className="text-white font-mono font-bold text-lg">
                      {data.shippingInfo.externalTrackingNumber}
                    </p>
                  )}
                  {data.shippingInfo.trackingUrl && (
                    <p className="text-white/30 text-[10px] mt-1">Toca para rastrear en línea</p>
                  )}
                </div>
              )}

              {/* Código */}
              {data.shippingInfo.shippingCode && (
                <div className="bg-white/5 rounded-2xl p-4">
                  <p className="text-white/50 text-xs mb-1">Código de envío</p>
                  <p className="text-white font-mono font-bold text-lg">
                    {data.shippingInfo.shippingCode}
                  </p>
                </div>
              )}

              {/* Agencia destino */}
              {pickupAgency && (
                <div className="bg-white/5 rounded-2xl p-4">
                  <p className="text-white/50 text-xs mb-1">Agencia de retiro</p>
                  <p className="text-white font-semibold">
                    {pickupAgency}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Elegir agencia Shalom (gate pre-despacho) */}
        {clientState === "recojo" && (
          <AgencyPicker
            orderNumber={orderNumber}
            province={data.customer.province}
            city={data.customer.city}
            onConfirmed={() => fetchTracking()}
          />
        )}

        {/* Products */}
        <div className="bg-white/5 backdrop-blur-lg rounded-3xl p-6 border border-white/10">
          <h3 className="text-white font-semibold mb-4 flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-purple-400" />
            Tu pedido ({data.items.length}{" "}
            {data.items.length === 1 ? "producto" : "productos"})
          </h3>
          <div className="space-y-3">
            {data.items.map((item, index) => (
              <div
                key={index}
                className="flex justify-between items-start py-3 border-b border-white/10 last:border-0"
              >
                <div className="flex-1">
                  <p className="text-white font-medium">{item.productName}</p>
                  {item.attributes &&
                    Object.keys(item.attributes).length > 0 && (
                      <p className="text-white/50 text-sm">
                        {Object.entries(item.attributes)
                          .map(([key, value]) => `${key}: ${value}`)
                          .join(" | ")}
                      </p>
                    )}
                  <p className="text-white/50 text-sm">
                    Cantidad: {item.quantity} × S/ {item.unitPrice.toFixed(2)}
                  </p>
                  {!!item.discount && (
                    <p className="text-green-400 text-sm">Descuento: - S/ {item.discount.toFixed(2)}</p>
                  )}
                </div>
                <p className="text-white font-medium">
                  S/ {item.subtotal.toFixed(2)}
                </p>
              </div>
            ))}
          </div>

          {data.customerNotes?.trim() && (
            <div className="mt-4 pt-4 border-t border-white/10">
              <h4 className="text-white font-semibold mb-2">
                Comentarios del pedido
              </h4>
              <p className="text-white/70 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                {data.customerNotes}
              </p>
            </div>
          )}

          {/* Totals */}
          <div className="mt-4 pt-4 border-t border-white/10 space-y-2">
            {totalBreakdown(data).map((row) => (
              <div key={row.label} className="flex justify-between text-white/70 text-sm">
                <span>{row.label}</span>
                <span>{row.amount < 0 ? "- " : ""}S/ {Math.abs(row.amount).toFixed(2)}</span>
              </div>
            ))}
            <div className="flex justify-between text-white">
              <span className="text-white/70">Total del pedido</span>
              <span className="font-bold text-lg">
                S/ {data.totals.grandTotal.toFixed(2)}
              </span>
            </div>
            {data.totals.totalPaid > 0 && (
              <div className="flex justify-between text-green-400">
                <span>Pagado</span>
                <span>- S/ {data.totals.totalPaid.toFixed(2)}</span>
              </div>
            )}
            {inReview > 0 && (
              <div className="flex justify-between text-purple-300">
                <span>Pago en revisión</span>
                <span>- S/ {inReview.toFixed(2)}</span>
              </div>
            )}
            {due > 0 && (
              <div className="flex justify-between text-amber-400">
                <span>Pendiente de pago</span>
                <span className="font-semibold">
                  S/ {due.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Cobro con Mercado Pago / Yape — solo en los estados donde
            corresponde. Atados a clientState (no a pendingAmount>0 solo)
            para que nunca se muestren en "camino"/"cobrado", donde ya se
            despachó o entregó aunque quedara un saldo residual. */}
        {clientState === "yape" && (
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-3xl p-6 text-center space-y-1">
            <p className="text-amber-200 font-bold">
              Tu comprobante de Yape está en revisión
            </p>
            <p className="text-white/60 text-sm">
              El vendedor lo confirma en un máximo de 30 minutos y tu clave se activa sola.
            </p>
          </div>
        )}

        {clientState === "deuda" && (
          <div className="bg-white/5 backdrop-blur-lg rounded-3xl p-6 border border-white/10 space-y-4">
            {due > 0 && (
              <>
                <div>
                  <p className="text-white/60 text-sm">Saldo contraentrega</p>
                  <p className="text-amber-400 font-bold text-3xl">
                    S/ {due.toFixed(2)}
                  </p>
                </div>
                <p className="text-white/70 text-sm">
                  Tu pedido puede salir a despacho con este saldo. Paga tu saldo para{" "}
                  <span className="font-semibold text-white">habilitar tu clave de envío</span>: la entrega se
                  hace cuando la tienda valide el pago total.
                </p>
              </>
            )}

            {inReview > 0 && mpInReview === null && (
              <div role="status" className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-3 flex items-start gap-2">
                <Clock className="h-4 w-4 text-purple-300 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-purple-100 text-sm font-semibold">Pago en revisión: S/ {inReview.toFixed(2)}</p>
                  <p className="text-purple-200 text-xs leading-snug">
                    La tienda aún no lo valida. Tu clave de envío se habilita cuando el pago total esté validado.
                  </p>
                </div>
              </div>
            )}

            {mpInReview !== null && (
              <div role="status" className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-3 flex items-start gap-2">
                <Clock className="h-4 w-4 text-purple-300 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-purple-100 text-sm font-semibold">
                    Pago de S/ {mpInReview.toFixed(2)} en validación por la tienda
                  </p>
                  <p className="text-purple-200 text-xs leading-snug">
                    Tu pago con Mercado Pago está en validación. Te avisaremos al aprobarse.
                  </p>
                </div>
              </div>
            )}

            {/* Con pagos en revisión no se ofrece cobro en línea: cobraría también ese monto. */}
            {showPayTabs && mpInReview === null && inReview === 0 && (
              <div role="tablist" aria-label="Paga en línea" className="grid grid-cols-2 gap-2 bg-black/20 p-1 rounded-2xl">
                {([
                  ["mp", "Mercado Pago"],
                  ["yape", "Yape"],
                ] as const).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={activePayTab === tab}
                    onClick={() => setPayTab(tab)}
                    className={`py-2 rounded-xl text-sm font-semibold transition-colors ${activePayTab === tab
                        ? "bg-[#4C2FB5] text-white"
                        : "text-white/60 hover:text-white"
                      }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {inReview > 0 && due > 0 && mpInReview === null && (
              <p className="text-white/70 text-sm">
                Coordina el resto con {data.businessName || "la tienda"}.
                {businessPhone && (
                  <> <a href={`tel:${businessPhone}`} className="text-amber-200 font-semibold underline">Contactar a la tienda</a></>
                )}
              </p>
            )}

            {mpInReview !== null || inReview > 0 ? null : canPayWithMp ? (
              activePayTab === "mp" && <>
                <button
                  onClick={handlePayWithMp}
                  disabled={payingMp}
                  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold py-4 rounded-2xl transition-colors"
                >
                  {payingMp ? (
                    <>
                      <span className="h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      Redirigiendo a Mercado Pago...
                    </>
                  ) : (
                    <>
                      Pagar S/ {data.totals.pendingAmount.toFixed(2)} con
                      <span className="bg-white text-sky-600 font-extrabold text-xs px-2 py-1 rounded-md">
                        mercadopago
                      </span>
                    </>
                  )}
                </button>

                {paymentError && (
                  <p className="text-red-400 text-sm text-center">{paymentError}</p>
                )}

                <p className="text-white/40 text-xs text-center">
                  Tarjeta, Yape y transferencia · procesado por Mercado Pago
                </p>

                <div className="bg-purple-500/10 border border-purple-500/20 rounded-xl p-3 flex items-start gap-2">
                  <Lock className="h-4 w-4 text-purple-300 mt-0.5 flex-shrink-0" />
                  <p className="text-purple-200 text-xs leading-snug">
                    Pagas en línea con tarjeta o Yape dentro de Mercado Pago. Cuando Mercado
                    Pago lo aprueba, tu pago queda validado y se descuenta de tu saldo.
                  </p>
                </div>
              </>
            ) : (
              <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 space-y-3" role="status">
                <p className="text-amber-200 font-semibold">Pago en línea no disponible</p>
                <p className="text-white/70 text-sm">
                  Contacta a {data.businessName || "la tienda"} para coordinar el pago de tu pedido.
                  Tu saldo y tu clave de envío se actualizarán cuando el pago esté confirmado.
                </p>
                {businessPhone && (
                  <a
                    href={`tel:${businessPhone}`}
                    className="inline-flex items-center justify-center border border-amber-400/40 text-amber-200 font-semibold py-2 px-4 rounded-xl hover:bg-amber-500/10"
                  >
                    Contactar a la tienda
                  </a>
                )}
              </div>
            )}

            {/* Yape directo — opcional, requiere flag + número del negocio */}
            {mpInReview === null && inReview === 0 && showPayTabs && activePayTab === "yape" && data.yapeDirectNumber && (
              <YapePanel
                orderNumber={orderNumber}
                amount={data.totals.pendingAmount}
                yapeNumber={data.yapeDirectNumber}
                businessName={data.businessName}
                qrImageUrl={data.yapeQrImageUrl}
                onSubmitted={() => fetchTracking()}
              />
            )}
            {mpInReview === null && inReview === 0 && !showPayTabs && data.yapeDirectoEnabled && data.yapeDirectNumber && (
              <>
                <button
                  onClick={() => setShowYapePanel((v) => !v)}
                  className="w-full text-center text-white/60 text-xs underline underline-offset-2"
                >
                  {showYapePanel ? "Ocultar pago por Yape" : "¿Prefieres pagar por Yape?"}
                </button>
                {showYapePanel && (
                  <YapePanel
                    orderNumber={orderNumber}
                    amount={data.totals.pendingAmount}
                    yapeNumber={data.yapeDirectNumber}
                    businessName={data.businessName}
                    qrImageUrl={data.yapeQrImageUrl}
                    onSubmitted={() => fetchTracking()}
                  />
                )}
              </>
            )}

            {due > 0 && (
              <p className="text-white/30 text-[10px] text-center leading-snug">
                Si el saldo no se paga y el pedido no se retira dentro del plazo del
                courier, puede pasar a destrucción/abandono según sus políticas de
                transporte. {data.businessName || "La empresa"} no se hace responsable
                por pérdidas ni reembolsos en ese caso.
              </p>
            )}
          </div>
        )}

        {/* Upsell antes del pago */}
        {clientState === "deuda" && (
          <UpsellList orderNumber={orderNumber} offers={upsellAntes} onAdded={handleUpsellAdded} />
        )}

        {privateCode && (
          <div
            className="bg-[#027778]/15 border border-[#027778]/40 rounded-3xl p-6 space-y-3"
            data-testid="private-delivery-code"
          >
            <h3 className="text-[#C0DDDE] font-semibold flex items-center gap-2">
              <KeyRound className="h-5 w-5" />
              {privateCode.used ? "Código de entrega usado" : "Tu código de entrega"}
            </h3>
            <div className="bg-black/20 border border-dashed border-[#C0DDDE]/40 rounded-2xl p-5 text-center">
              <p className="text-white font-mono font-extrabold text-4xl tracking-[0.5em] mt-1">
                {privateCode.code}
              </p>
            </div>
            {privateCode.used ? (
              <p className="text-white/60 text-sm">El repartidor ya lo usó para confirmar tu entrega.</p>
            ) : (
              <>
                <p className="text-white/70 text-sm">
                  Dáselo al repartidor solo cuando tengas el pedido en tus manos. Nadie de la tienda te lo pedirá por chat.
                </p>
                {privateCode.payOnDelivery !== null && (
                  <p className="text-amber-200 text-sm font-semibold">
                    Paga S/ {privateCode.payOnDelivery.toFixed(2)} al recibir.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {hintPrivateCode && (
          <div className="bg-white/5 border border-white/10 rounded-3xl p-5 flex items-start gap-3">
            <KeyRound className="h-5 w-5 text-[#C0DDDE] mt-0.5 flex-shrink-0" />
            <p className="text-white/70 text-sm">
              Tu código para el repartidor está en el link que te enviamos por WhatsApp.
            </p>
          </div>
        )}

        {keyLocked && (
          <form
            className="bg-amber-500/10 border border-amber-500/20 rounded-3xl p-6 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (/^\d{4}$/.test(phoneInput)) setPhoneLast4(phoneInput);
            }}
          >
            <div className="flex items-start gap-3">
              <Lock className="h-5 w-5 text-amber-300 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-amber-200 font-semibold">Tu pedido está pagado. Confirma que eres tú</p>
                <p className="text-white/60 text-sm mt-1">
                  Escribe los últimos 4 dígitos del celular con el que hiciste el pedido para ver tu clave de envío.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="0000"
                aria-label="Últimos 4 dígitos del celular"
                className="flex-1 min-w-0 bg-black/20 border border-white/10 rounded-xl px-4 py-3 text-white font-mono tracking-[0.4em] text-center"
              />
              <button
                type="submit"
                disabled={phoneInput.length !== 4}
                className="bg-amber-400 text-slate-900 font-semibold rounded-xl px-5 py-3 disabled:opacity-40"
              >
                Ver clave
              </button>
            </div>
            {phoneLast4 && (
              <p className="text-red-300 text-sm">Esos dígitos no coinciden. Revisa e intenta de nuevo.</p>
            )}
          </form>
        )}

        {deliveryCodeBlocked && (
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-3xl p-6 flex items-start gap-3">
            <Lock className="h-5 w-5 text-amber-300 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-amber-200 font-semibold">Clave de envío bloqueada</p>
              <p className="text-white/60 text-sm mt-1">
                Tu clave se habilita cuando el pago total del pedido esté confirmado.
              </p>
            </div>
          </div>
        )}

        {/* Código y descargas requieren saldo válido, aunque el pedido esté en camino. */}
        {(clientState === "pagado" || clientState === "camino" || clientState === "cobrado") &&
          deliveryCode && (
            <div className="bg-green-500/10 border border-green-500/20 rounded-3xl p-6 space-y-4">
              <h3 className="text-green-300 font-semibold flex items-center gap-2">
                <ShieldCheck className="h-5 w-5" />
                Clave de envío activa
              </h3>
              <div className="bg-black/20 border border-dashed border-green-500/30 rounded-2xl p-5 text-center">
                <p className="text-white/40 text-[10px] uppercase tracking-widest">
                  Muéstralo al recibir tu pedido
                </p>
                <p className="text-green-300 font-mono font-extrabold text-4xl tracking-[0.5em] mt-1">
                  {deliveryCode}
                </p>
                {pickupAgency && (
                  <p className="text-white/50 text-xs mt-2">
                    {pickupAgency}
                  </p>
                )}
              </div>
              <div className="flex gap-3">
                <a
                  href={`${process.env.NEXT_PUBLIC_API_VENTAS}/tracking/${orderNumber}/constancia.pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 flex items-center justify-center gap-2 bg-white/5 border border-white/10 text-white text-xs font-semibold py-3 rounded-xl hover:bg-white/10"
                >
                  <Download className="h-4 w-4" /> Constancia de pago
                </a>
                <a
                  href={`${process.env.NEXT_PUBLIC_API_VENTAS}/tracking/${orderNumber}/guia.pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 flex items-center justify-center gap-2 bg-white/5 border border-white/10 text-white text-xs font-semibold py-3 rounded-xl hover:bg-white/10"
                >
                  <Download className="h-4 w-4" /> Guía de envío
                </a>
              </div>
            </div>
          )}

        {/* Upsell después del pago, antes del despacho */}
        {clientState === "pagado" && (
          <UpsellList orderNumber={orderNumber} offers={upsellDespues} onAdded={handleUpsellAdded} />
        )}

        {/* Entrega validada: «Recibí» con la llave del link o los últimos 4 dígitos del celular. */}
        {data.receiptConfirmation && (
          <ReceiptConfirm
            orderNumber={orderNumber}
            apiBase={process.env.NEXT_PUBLIC_API_VENTAS}
            accessKey={accessKey}
            phoneLast4={phoneLast4}
            receipt={data.receiptConfirmation}
            onConfirmed={() => void fetchTracking()}
          />
        )}

        {/* Confirmar recepción (pedidos fuera de la entrega validada: sin cambios) */}
        {clientState === "camino" && !data.receiptConfirmation && (
          <div className="bg-white/5 backdrop-blur-lg rounded-3xl p-6 border border-white/10 text-center space-y-3">
            <p className="text-white font-semibold">¿Ya recibiste tu pedido?</p>
            <p className="text-white/50 text-xs">Confírmalo para cerrar tu orden.</p>
            <button
              onClick={handleConfirmReceipt}
              disabled={confirmingReceipt}
              className="w-full border border-green-500/40 text-green-300 font-bold py-3 rounded-2xl disabled:opacity-50"
            >
              {confirmingReceipt ? "Confirmando..." : "✓ Confirmar que recibí mi pedido"}
            </button>
            {receiptError && <p className="text-red-400 text-sm">{receiptError}</p>}
          </div>
        )}

        {/* Recompra: solo si el backend la anuncia; sus rutas aún no existen y darían 404. */}
        {clientState === "cobrado" && data.paymentCapabilities?.recompra === true && (
          <RecompraFlow orderNumber={orderNumber} defaultAddress={customerAddress} />
        )}

        {/* Footer */}
        <div className="text-center text-white/40 text-sm py-4">
          <p>¿Tienes alguna pregunta sobre tu pedido?</p>
          <p>
            Contáctanos con tu número de orden:{" "}
            <span className="font-mono text-purple-300">
              {data.orderNumber}
            </span>
          </p>
          <div className="mt-8 pt-8 border-t border-white/5 opacity-50">
            <p className="tracking-widest uppercase text-[10px] font-bold text-purple-300">
              By Powip
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
