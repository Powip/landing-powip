import type { RepartidorOrder } from "./types";

const COLOR = { CAMBIO: "bg-[#7a1fb5]", FALTANTE: "bg-[#1f4fc7]", RECOJO: "bg-[#b4520c]", CANCELACION: "bg-[#4b5563]" } as const;
const ICONO = { CAMBIO: "⇄", FALTANTE: "＋", RECOJO: "↩", CANCELACION: "−" } as const;

/** FEAT-44: el repartidor tiene que saber que no es una venta y de qué pedido viene. */
export function CambioTag({ cambio }: { cambio: RepartidorOrder["cambio"] }) {
  if (!cambio || !COLOR[cambio.tipo]) return null;
  const line = (label: string, items?: string[]) =>
    items && items.length > 0 && <p className="mt-0.5 text-xs font-semibold text-[#1F2937]">{label} {items.join(", ")}</p>;
  return (
    <>
      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#6B7280]" data-testid="rep-cambio">
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold text-white ${COLOR[cambio.tipo]}`}>{ICONO[cambio.tipo]} {cambio.tipo}</span>
        de {cambio.origen}
      </p>
      {line("Entrega", cambio.entrega)}
      {line("Recoge", cambio.recoge)}
    </>
  );
}
