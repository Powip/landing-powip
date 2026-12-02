import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Portal del repartidor (parte 1): renderiza la página real con el polling simulado.
const require = createRequire(import.meta.url);
function load(filename, dependencies) {
  const source = readFileSync(new URL(filename, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => name in dependencies ? dependencies[name] : require(name),
    process: { env: { NEXT_PUBLIC_API_VENTAS: "http://unit.test" } },
  });
  return exports;
}

const format = load("../src/components/repartidor/format.ts", {});
const orderCard = load("../src/components/repartidor/OrderCard.tsx", { "./format": format });
let resource;
let pollingOptions;
const page = load("../src/app/rep/[token]/page.tsx", {
  "next/navigation": { useParams: () => ({ token: "TEST_TOKEN_43_CHARS" }) },
  "@/components/repartidor/OrderCard": orderCard,
  "@/components/repartidor/format": format,
  "@/lib/usePollingResource": { usePollingResource: (options) => {
    pollingOptions = options;
    return resource;
  } },
}).default;

function order(overrides = {}) {
  return {
    orderId: "o-1", orderNumber: "ORD-000005", itemsSummary: "1x Polo", customerName: "Cliente Prueba",
    dniMasked: "•••••678", phone: "987654321", address: "Av. Prueba 123 · Lima", note: "Tocar timbre",
    mapsUrl: "https://www.google.com/maps/search/?api=1&query=-12,-77", paymentType: "COD",
    advancePaid: null, amountToCollect: 65, status: "ASSIGNED", cancelled: false,
    ...overrides,
  };
}

function link(overrides = {}) {
  return {
    label: "OLV-02DIC", businessName: "Tienda Prueba", driverName: "Carlos", courierName: "Olva Courier",
    active: true, status: "ACTIVE", expiresAt: new Date(Date.now() + 3600_000).toISOString(), locked: false,
    config: { showCollectAmount: true, allowVoucher: true, allowCash: true, requireDeliveryPhoto: false },
    totals: { orders: 2, delivered: 1 },
    orders: [order(), order({ orderId: "o-2", orderNumber: "ORD-000006", paymentType: "PREPAID", amountToCollect: null, status: "DELIVERED" })],
    ...overrides,
  };
}

function render(data, error = null) {
  resource = { data, loading: false, error, refetch: () => {} };
  return renderToStaticMarkup(React.createElement(page));
}

test("consulta el backend real cada 20 s y para cuando el link deja de estar activo", () => {
  render(link());
  assert.equal(pollingOptions.url, "http://unit.test/rep/TEST_TOKEN_43_CHARS");
  assert.equal(pollingOptions.intervalMs, 20000);
  assert.equal(pollingOptions.cache, "no-store");
  assert.equal(pollingOptions.shouldStopPolling({ active: false }), true);
  assert.equal(pollingOptions.shouldStopPolling({ active: true }), false);
});

test("link activo: cabecera, contador y tarjetas sin botones de validar", () => {
  const html = render(link());
  assert.match(html, /Portal del repartidor/);
  assert.match(html, /Tienda Prueba/);
  assert.match(html, /Pedidos del día — 1 de 2 entregados/);
  assert.match(html, /OLV-02DIC · Carlos/);
  assert.match(html, /Cobrar S\/ 65\.00/);
  assert.match(html, /Contra entrega/);
  assert.match(html, /Entregado/);
  assert.match(html, /Tocar timbre/);
  assert.doesNotMatch(html, /Validar|Confirmar entrega|código/i);
});

test("monto oculto si la tienda lo apagó", () => {
  const html = render(link({ config: { ...link().config, showCollectAmount: false } }));
  assert.doesNotMatch(html, /Cobrar S\//);
});

test("adelanto: muestra lo ya pagado y el saldo", () => {
  const html = render(link({ orders: [order({ paymentType: "COD_ADVANCE", advancePaid: 30, amountToCollect: 35 })] }));
  assert.match(html, /COD \+ Adelanto/);
  assert.match(html, /Adelanto S\/ 30\.00 ya pagado · Cobra el saldo de S\/ 35\.00 en efectivo/);
});

test("anulado o vencido: «Link no disponible» sin datos de clientes", () => {
  for (const status of ["CANCELLED", "EXPIRED"]) {
    const html = render(link({ active: false, status, orders: [] }));
    assert.match(html, /Link no disponible/);
    assert.doesNotMatch(html, /Cliente Prueba|Portal del repartidor/);
  }
  assert.match(render(link({ active: false, status: "CANCELLED", orders: [] })), /La tienda anuló este link/);
});

test("token inválido (404): «Link no disponible»", () => {
  const html = render(null, "Este link no existe o ya no está disponible.");
  assert.match(html, /Link no disponible/);
  assert.match(html, /no existe/);
});

test("WhatsApp con 51 para celulares de 9 dígitos", () => {
  assert.equal(format.whatsappHref("987 654 321"), "https://wa.me/51987654321");
  assert.equal(format.whatsappHref("+51987654321"), "https://wa.me/51987654321");
});
