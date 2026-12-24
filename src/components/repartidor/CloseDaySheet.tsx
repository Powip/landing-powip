"use client";

import { useState } from "react";
import { Banknote, Flag, Loader2, X } from "lucide-react";
import { money } from "./format";
import type { RepartidorCloseInput, RepartidorLink } from "./types";
import type { CodeResult } from "./useRepPortal";

/** Efectivo que el repartidor entrega: acepta 0 y coma decimal; null si no es un monto válido con 2 decimales. */
export function parseCash(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100) / 100 === value ? value : null;
}

export interface CloseDaySummary {
  delivered: number;
  failed: number;
  /** Pedidos sin entregar: vuelven con el repartidor a la tienda. */
  pending: number;
  /** Hubo cobros en efectivo (aunque la tienda oculte los montos). */
  hasCash: boolean;
  /** Efectivo cobrado según lo registrado; null si la tienda oculta los montos. */
  cashExpected: number | null;
  vouchersPending: number;
  /** Yape, Plin o transferencia: fue directo a la tienda, no se rinde. null si la tienda oculta los montos. */
  direct: number | null;
}

/** Mismas cuentas que el servidor: efectivo por validar o validado (no el rechazado). */
export function closeDaySummary(link: Pick<RepartidorLink, "orders">): CloseDaySummary {
  const payments = link.orders.flatMap((order) => order.driverPayments);
  const cash = payments.filter((payment) => payment.kind === "CASH" && payment.status !== "REJECTED");
  const hidden = cash.some((payment) => payment.amount === null);
  const vouchers = payments.filter((payment) => payment.kind === "VOUCHER" && payment.status !== "REJECTED");
  return {
    delivered: link.orders.filter((order) => order.status === "DELIVERED").length,
    failed: link.orders.filter((order) => order.status === "FAILED").length,
    pending: link.orders.filter((order) => order.status === "ASSIGNED").length,
    hasCash: cash.length > 0,
    cashExpected: hidden ? null : Math.round(cash.reduce((total, payment) => total + (payment.amount ?? 0), 0) * 100) / 100,
    vouchersPending: payments.filter((payment) => payment.kind === "VOUCHER" && payment.status === "PENDING").length,
    direct: vouchers.some((payment) => payment.amount === null)
      ? null
      : Math.round(vouchers.reduce((total, payment) => total + (payment.amount ?? 0), 0) * 100) / 100,
  };
}

interface CloseDaySheetProps {
  link: RepartidorLink;
  onClose: () => void;
  onSubmit: (input: RepartidorCloseInput) => Promise<CodeResult<unknown>>;
  /** Entrega validada: abre la hoja para subir el comprobante del depósito que falta. */
  onDeposit?: () => void;
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between py-2 text-sm">
      <span className="text-[#6B7280]">{label}</span>
      <span className={strong ? "font-heading font-bold text-[#1F2937]" : "font-semibold text-[#1F2937]"}>{value}</span>
    </div>
  );
}

// Parte 5: «Finalizar ruta y cerrar el día». Resume el día, pide cuánto efectivo entrega (si cobró en efectivo) y una
// nota si no cuadra, y que confirme que los pedidos sin entregar vuelven con él. Solo con señal.
export default function CloseDaySheet({ link, onClose, onSubmit, onDeposit }: CloseDaySheetProps) {
  const summary = closeDaySummary(link);
  // Entrega validada: el efectivo no se «declara»; se rinde con comprobantes de depósito. El servidor toma lo depositado
  // y no deja cerrar mientras falte (esta hoja solo lo avisa antes).
  const deposit = link.reviewMode ? (link.cashDeposit ?? null) : null;
  const byDeposit = deposit !== null && (deposit.cashExpected > 0 || deposit.deposits.length > 0);
  const missingDeposit = byDeposit ? deposit.missing : 0;
  const [cashText, setCashText] = useState(summary.cashExpected !== null && summary.hasCash ? summary.cashExpected.toFixed(2) : "");
  const [note, setNote] = useState("");
  const [confirmPending, setConfirmPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cash = summary.hasCash && !byDeposit ? parseCash(cashText) : null;
  const difference = cash !== null && summary.cashExpected !== null ? Math.round((cash - summary.cashExpected) * 100) / 100 : null;
  const mismatch = difference !== null && Math.abs(difference) > 0.005;
  const cashProblem =
    byDeposit ? (missingDeposit > 0.005 ? `Falta el comprobante de ${money(missingDeposit)} de efectivo.` : null)
    : summary.hasCash && cash === null ? "Escribe cuánto efectivo entregas a la tienda."
    : null;
  const noteProblem = mismatch && note.trim().length < 3 ? "El efectivo no cuadra. Cuenta brevemente qué pasó." : null;
  const canSend = !busy && !cashProblem && !noteProblem && (summary.pending === 0 || confirmPending);

  async function submit() {
    if (!canSend) return;
    setBusy(true);
    setError(null);
    const result = await onSubmit({ cashDeclared: cash, note: note.trim() || null, confirmPending: summary.pending > 0 && confirmPending });
    setBusy(false);
    // Con éxito la página pasa sola a «¡Ruta completada!».
    if (!result.ok) setError(result.message);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" role="dialog" aria-modal="true" aria-labelledby="close-day-title">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 pb-6 font-sans">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="close-day-title" className="font-heading text-lg font-bold text-[#1F2937]">
              Cerrar el día
            </h2>
            <p className="text-xs text-[#6B7280]">
              {link.label} · {link.driverName}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Cerrar" className="rounded-lg p-2 text-[#6B7280] hover:bg-[#F3F4F6]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Resumen de tu ruta</p>
        <div className="mb-4 divide-y divide-gray-100 rounded-xl border border-gray-200 px-4">
          <Row label="Entregados" value={String(summary.delivered)} strong />
          <Row label="No entregados" value={String(summary.failed)} />
          <Row label="Sin entregar (vuelven a la tienda)" value={String(summary.pending)} />
          {summary.vouchersPending > 0 && <Row label="Vouchers por validar" value={String(summary.vouchersPending)} />}
          {summary.hasCash && summary.cashExpected !== null && <Row label="Efectivo cobrado" value={money(summary.cashExpected)} strong />}
        </div>

        {deposit && (deposit.cashExpected > 0 || (summary.direct ?? 0) > 0) && (
          <p data-testid="close-rendition" className="mb-4 text-sm font-semibold text-[#1F2937]">
            {(summary.direct ?? 0) > 0
              ? `Cobraste ${money(deposit.cashExpected + (summary.direct ?? 0))}. ${money(summary.direct ?? 0)} fue por Yape/Plin directo a la tienda. `
              : `Cobraste ${money(deposit.cashExpected)}. `}
            {deposit.cashExpected > 0 ? `Rindes ${money(deposit.cashExpected)}.` : "No tienes efectivo por rendir."}
          </p>
        )}

        {byDeposit && deposit && (
          <div data-testid="close-deposit" className={`mb-4 rounded-lg px-3 py-3 text-sm ${missingDeposit > 0.005 ? "bg-red-50 text-red-700" : "bg-[#C0DDDE] text-[#027778]"}`}>
            <p className="font-semibold">
              Efectivo cobrado {money(deposit.cashExpected)} · depositado {money(deposit.deposited)}
            </p>
            <p className="mt-0.5 text-xs">
              {missingDeposit > 0.005
                ? `Falta depositar ${money(missingDeposit)}. Yapea o deposita a la tienda y sube la foto del comprobante para poder cerrar.`
                : "Tus comprobantes quedan por validar en la tienda."}
            </p>
            {missingDeposit > 0.005 && onDeposit && (
              <button type="button" onClick={onDeposit} className="mt-2 w-full rounded-lg bg-[#4C2FB5] px-3 py-2 text-sm font-semibold text-white">
                Subir comprobante del depósito
              </button>
            )}
          </div>
        )}

        {summary.hasCash && !byDeposit && (
          <>
            <label htmlFor="close-cash" className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
              Efectivo que entregas a la tienda
            </label>
            <div className="mb-1 flex items-center rounded-lg border border-gray-200 px-3 focus-within:border-[#4C2FB5]">
              <span className="text-sm font-semibold text-[#6B7280]">S/</span>
              <input
                id="close-cash"
                type="text"
                inputMode="decimal"
                value={cashText}
                onChange={(event) => setCashText(event.target.value.replace(/[^\d.,]/g, "").slice(0, 10))}
                className="w-full bg-transparent px-2 py-3 font-heading text-lg font-bold text-[#1F2937] focus:outline-none"
              />
            </div>
            <p className={`mb-4 flex items-start gap-1 text-xs ${cashProblem || mismatch ? "font-semibold text-red-700" : "text-[#6B7280]"}`}>
              <Banknote className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {cashProblem ??
                  (mismatch && difference !== null
                    ? `${difference < 0 ? "Faltan" : "Sobran"} ${money(Math.abs(difference))} respecto a lo cobrado.`
                    : "Cuenta el efectivo antes de entregarlo.")}
              </span>
            </p>
          </>
        )}

        <label htmlFor="close-note" className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
          {mismatch ? "Qué pasó con el efectivo" : "Nota para la tienda (opcional)"}
        </label>
        <textarea
          id="close-note"
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, 400))}
          rows={2}
          placeholder={mismatch ? "Ej.: di vuelto de más a un cliente" : ""}
          className={`mb-1 w-full rounded-lg border px-3 py-2 text-sm text-[#1F2937] focus:border-[#4C2FB5] focus:outline-none ${
            noteProblem ? "border-red-300" : "border-gray-200"
          }`}
        />
        <p className={`mb-4 text-xs ${noteProblem ? "font-semibold text-red-700" : "text-[#6B7280]"}`}>
          {noteProblem ?? "La tienda la verá en el cierre."}
        </p>

        {summary.pending > 0 && (
          <label className="mb-4 flex items-start gap-3 rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-900">
            <input
              type="checkbox"
              checked={confirmPending}
              onChange={(event) => setConfirmPending(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#4C2FB5]"
            />
            <span>
              {summary.pending === 1
                ? "El pedido sin entregar vuelve conmigo a la tienda."
                : `Los ${summary.pending} pedidos sin entregar vuelven conmigo a la tienda.`}
            </span>
          </label>
        )}

        {error && (
          <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSend}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#4C2FB5] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />}
          {busy ? "Cerrando…" : "Cerrar el día"}
        </button>
        <p className="mt-2 text-center text-xs text-[#6B7280]">Al cerrar, el link se desactiva y la tienda recibe el reporte.</p>
      </div>
    </div>
  );
}
