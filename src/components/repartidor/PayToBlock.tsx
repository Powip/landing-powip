import { CreditCard, Landmark, MessageCircle, Smartphone } from "lucide-react";
import { whatsappHref } from "./format";
import type { RepartidorPayTo } from "./types";

interface PayToBlockProps {
  payTo: RepartidorPayTo;
  title: string;
}

// Entrega validada: medios de pago del negocio tal como la tienda los registró (Cotizaciones › Medios de pago, ficha
// de la empresa y Mercado Pago conectado). Si falta un dato, no se muestra: nunca se inventa una cuenta.
export default function PayToBlock({ payTo, title }: PayToBlockProps) {
  const empty = payTo.destinations.length === 0 && !payTo.mercadoPago;
  return (
    <section data-testid="rep-pay-to" className="mb-4 rounded-lg border border-gray-200 bg-[#F3F4F6] p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">{title}</p>
      {empty && (
        <p className="text-xs font-medium text-amber-800">
          La tienda no registró sus medios de pago. Pregúntale a dónde depositar antes de enviar.
        </p>
      )}
      <ul className="space-y-2">
        {payTo.destinations.map((item) => (
          <li key={item.id} className="rounded-lg bg-white px-3 py-2 text-xs text-[#1F2937]">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              {item.method === "YAPE_QR" ? <Smartphone className="h-4 w-4 text-[#4C2FB5]" /> : <Landmark className="h-4 w-4 text-[#156588]" />}
              {item.label}
            </p>
            <p className="mt-0.5 text-[#6B7280]">Titular: {item.holder}</p>
            {item.phone && <p className="font-semibold">Celular: {item.phone}</p>}
            {item.bank && <p>Banco: {item.bank}</p>}
            {item.accountNumber && <p className="font-semibold">Cuenta: {item.accountNumber}</p>}
            {item.cci && <p>CCI: {item.cci}</p>}
            {item.qrUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- QR que subió la tienda
              <img src={item.qrUrl} alt={`QR de ${item.label}`} className="mt-2 h-32 w-32 rounded-lg bg-white object-contain" />
            )}
          </li>
        ))}
        {payTo.mercadoPago && (
          <li className="flex items-start gap-1.5 rounded-lg bg-white px-3 py-2 text-xs text-[#1F2937]">
            <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-[#156588]" />
            <span>La tienda acepta Mercado Pago: el cliente puede pagar con tarjeta desde su link de seguimiento.</span>
          </li>
        )}
      </ul>
      {payTo.whatsapp && (
        <a
          href={whatsappHref(payTo.whatsapp)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center justify-center gap-1.5 rounded-lg border border-[#4C2FB5] bg-white px-3 py-2 text-xs font-semibold text-[#4C2FB5]"
        >
          <MessageCircle className="h-4 w-4" /> Escribir a la tienda por WhatsApp
        </a>
      )}
    </section>
  );
}
