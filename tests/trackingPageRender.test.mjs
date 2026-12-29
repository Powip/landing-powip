import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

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

const state = load("../src/components/rastreo/clientState.ts", {});
const codes = load("../src/components/rastreo/deliveryCode.ts", {});
const amounts = load("../src/components/rastreo/amounts.ts", {});
const receiptConfirm = load("../src/components/rastreo/ReceiptConfirm.tsx", {
  react: { ...React, useState: (initial) => [initial, () => {}] },
});
const brandHelpers = load("../src/components/rastreo/brand.ts", {});
let resource;
let pollingOptions;
let searchQuery = "";
const emptyComponent = () => null;
const page = load("../src/app/rastreo/[orderNumber]/page.tsx", {
  react: {
    ...React,
    useState: (initial) => [initial, () => {}],
    useEffect: () => {},
    useCallback: (callback) => callback,
  },
  "next/navigation": {
    useParams: () => ({ orderNumber: "TEST-ORDER" }),
    useSearchParams: () => new URLSearchParams(searchQuery),
  },
  "@/components/rastreo/clientState": state,
  "@/components/rastreo/deliveryCode": codes,
  "@/components/rastreo/amounts": amounts,
  "@/components/rastreo/brand": brandHelpers,
  "@/components/rastreo/AgencyPicker": { default: emptyComponent, __esModule: true },
  "@/components/rastreo/YapePanel": { default: emptyComponent, __esModule: true },
  "@/components/rastreo/CambioCliente": { default: emptyComponent, __esModule: true },
  "@/components/rastreo/ReceiptConfirm": receiptConfirm,
  "@/components/rastreo/UpsellList": { default: emptyComponent, __esModule: true },
  "@/components/rastreo/RecompraFlow": { default: () => React.createElement("i", null, "RECOMPRA-FLOW"), __esModule: true },
  "@/lib/usePollingResource": { usePollingResource: (options) => {
    pollingOptions = options;
    return resource;
  } },
}).default;

function fixture(overrides = {}) {
  return {
    orderNumber: "TEST-ORDER",
    status: "EN_ENVIO",
    deliveryType: "PROVINCIAS",
    customer: { fullName: "Synthetic Test Fixture" },
    items: [],
    timeline: [],
    totals: { grandTotal: 65, totalPaid: 25, pendingAmount: 40 },
    shippingInfo: { shippingKey: "TEST-SHIPPING-SECRET" },
    ...overrides,
  };
}

function render(data, error = null, query = "") {
  searchQuery = query;
  resource = { data, loading: false, error, refetch: () => {} };
  return renderToStaticMarkup(React.createElement(page));
}

for (const status of ["EN_ENVIO", "ENTREGADO"]) {
  // "both" lleva un deliveryCode mal formado: no es un código de Powip y no destraba la clave de agencia.
  for (const codeSource of ["shipping", "both"]) {
    test(`rendered ${status} with 65/25/40 hides ${codeSource} secrets`, () => {
      const html = render(fixture({
        status,
        ...(codeSource === "delivery" ? { shippingInfo: null } : {}),
        ...(codeSource !== "shipping" ? { deliveryCode: { code: "TEST-DELIVERY-SECRET", status: "activo" } } : {}),
      }));
      assert.doesNotMatch(html, /TEST-SHIPPING-SECRET|TEST-DELIVERY-SECRET|Clave de envío activa/);
      assert.match(html, /Clave de envío bloqueada/);
      assert.match(html, /40\.00/);
    });
  }

  test(`rendered fully paid ${status} preserves the usable shipping code`, () => {
    const html = render(fixture({ status, totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 } }));
    assert.match(html, /TEST-SHIPPING-SECRET/);
    assert.match(html, /Clave de envío activa/);
    assert.doesNotMatch(html, /Clave de envío bloqueada/);
  });
}

// Módulo Repartidor, parte 3: el código de 4 dígitos solo llega con la llave privada k del cliente.
test("private delivery code shows with balance and the COD amount, and hides the agency lock", () => {
  const html = render(fixture({
    shippingInfo: null,
    hasDeliveryCode: true,
    deliveryCode: { code: "0427", status: "activo" },
  }), null, "k=TEST-K");
  assert.match(html, /Tu código de entrega/);
  assert.match(html, />0427</);
  assert.match(html, /Paga S\/ 40\.00 al recibir/);
  assert.doesNotMatch(html, /Clave de envío bloqueada|está en el link que te enviamos/);
});

test("the tracking request forwards k encoded and never without it", () => {
  render(fixture(), null, "k=a b&c");
  assert.equal(pollingOptions.url, "http://unit.test/tracking/TEST-ORDER?k=a%20b");
  render(fixture());
  assert.equal(pollingOptions.url, "http://unit.test/tracking/TEST-ORDER");
});

test("the tracking request forwards the link token t only when well formed", () => {
  render(fixture(), null, "t=abc_DEF-123");
  assert.equal(pollingOptions.url, "http://unit.test/tracking/TEST-ORDER?t=abc_DEF-123");
  render(fixture(), null, "k=x&t=abc");
  assert.equal(pollingOptions.url, "http://unit.test/tracking/TEST-ORDER?k=x&t=abc");
  render(fixture(), null, "t=bad%26token");
  assert.equal(pollingOptions.url, "http://unit.test/tracking/TEST-ORDER");
});

test("a used private code tells the order was delivered", () => {
  const html = render(fixture({
    status: "ENTREGADO",
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    shippingInfo: null,
    deliveryCode: { code: "0427", status: "validado" },
  }), null, "k=TEST-K");
  assert.match(html, /Código de entrega usado/);
  assert.doesNotMatch(html, /al recibir/);
});

test("without k the page points to the WhatsApp link and shows no code", () => {
  const html = render(fixture({ shippingInfo: null, hasDeliveryCode: true }));
  assert.match(html, /Tu código para el repartidor está en el link que te enviamos por WhatsApp/);
  assert.doesNotMatch(html, /Tu código de entrega<|0427/);
});

test("an errored refresh hides a stale private code", () => {
  const html = render(fixture({ shippingInfo: null, deliveryCode: { code: "0427", status: "activo" } }), "refresh failed", "k=TEST-K");
  assert.doesNotMatch(html, /0427/);
});

test("backend-redacted key still explains the payment lock to an unpaid shipped customer", () => {
  const html = render(fixture({ shippingInfo: { shippingKey: null } }));
  assert.match(html, /Clave de envío bloqueada/);
  assert.doesNotMatch(html, /TEST-SHIPPING-SECRET|Clave de envío activa/);
});

test("paid order with a locked key (old link without token) asks for the last 4 phone digits and shows no key", () => {
  const html = render(fixture({
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    shippingInfo: { shippingKey: null, shippingKeyLocked: true },
  }));
  assert.match(html, /últimos 4 dígitos del celular/);
  assert.doesNotMatch(html, /TEST-SHIPPING-SECRET|Clave de envío activa|Esos dígitos no coinciden/);
});

test("an order with debt never offers the phone unlock", () => {
  const html = render(fixture({ shippingInfo: { shippingKey: null, shippingKeyLocked: false } }));
  assert.doesNotMatch(html, /últimos 4 dígitos del celular/);
});

test("cancelled paid render never includes either secret", () => {
  const html = render(fixture({
    status: "ANULADO",
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    deliveryCode: { code: "TEST-DELIVERY-SECRET", status: "activo" },
  }));
  assert.doesNotMatch(html, /TEST-SHIPPING-SECRET|TEST-DELIVERY-SECRET|Clave de envío activa/);
});

for (const pendingAmount of [undefined, null, "0", NaN, Infinity, -5]) {
  test(`rendered invalid balance ${String(pendingAmount)} never includes a secret`, () => {
    const html = render(fixture({ totals: { grandTotal: 65, totalPaid: 65, pendingAmount } }));
    assert.doesNotMatch(html, /TEST-SHIPPING-SECRET|Clave de envío activa/);
  });
}

test("an errored refresh hides even a stale fully paid resource", () => {
  const html = render(fixture({ totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 } }), "refresh failed");
  assert.doesNotMatch(html, /TEST-SHIPPING-SECRET|Clave de envío activa/);
});

test("rastreo opts into no-store and fail-closed polling", () => {
  render(fixture());
  assert.equal(pollingOptions.cache, "no-store");
  assert.equal(pollingOptions.discardDataOnError, true);
  assert.equal(pollingOptions.shouldStopPolling(fixture({ status: "ENTREGADO" })), false);
});

// FEAT-35: ms-ventas manda la agencia de Olva en shippingInfo.shippingOffice (Shalom usa shalomDestinationAgency).
test("Olva agency pickup shows the pickup office in the shipped card and next to the delivery code", () => {
  const html = render(fixture({
    courier: "Olva Courier",
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    shippingInfo: {
      shippingKey: "TEST-SHIPPING-SECRET",
      externalTrackingNumber: "TEST-OLVA-GUIDE",
      shippingOffice: "TEST OLVA AGENCY",
    },
  }));
  assert.match(html, /Agencia de retiro/);
  assert.equal(html.match(/TEST OLVA AGENCY/g)?.length, 2);
  assert.match(html, /TEST-OLVA-GUIDE/);
});

test("Shalom destination agency still wins over shippingOffice", () => {
  const html = render(fixture({
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    shippingInfo: {
      shippingKey: "TEST-SHIPPING-SECRET",
      shippingCode: "TEST-CODE",
      shalomDestinationAgency: "TEST SHALOM AGENCY",
      shippingOffice: "TEST OTHER OFFICE",
    },
  }));
  assert.match(html, /TEST SHALOM AGENCY/);
  assert.doesNotMatch(html, /TEST OTHER OFFICE/);
});

// Cotizaciones v2: saldo contraentrega, estado legible y Mercado Pago junto a Yape.
test("an order with a guide shows a customer label and never claims it was shipped", () => {
  const html = render(fixture({ status: "ASIGNADO_A_GUIA" }));
  assert.doesNotMatch(html, /ASIGNADO_A_GUIA/);
  assert.match(html, /En Preparación/);
  assert.doesNotMatch(html, /fue despachado|ya tiene tu paquete/);
  assert.match(html, /Te avisaremos por WhatsApp cuando salga a despacho/);
});

test("unknown statuses never leak the internal code", () => {
  const html = render(fixture({ status: "SOME_INTERNAL_STATE" }));
  assert.doesNotMatch(html, /SOME_INTERNAL_STATE/);
});

test("balance copy explains cash-on-delivery balance without wrong promises", () => {
  const html = render(fixture({ status: "PREPARADO", shippingInfo: null, paymentCapabilities: { mercadoPago: true } }));
  assert.match(html, /Saldo contraentrega/);
  assert.match(html, /puede salir a despacho con este saldo/);
  assert.doesNotMatch(html, /Sin pago no sale de despacho|no cobra efectivo|al instante/);
  assert.match(html, /Cuando Mercado\s+Pago lo aprueba, tu pago queda validado/);
});

test("a store with Mercado Pago and its own Yape offers both as payment tabs", () => {
  const html = render(fixture({
    status: "PREPARADO",
    shippingInfo: null,
    paymentCapabilities: { mercadoPago: true },
    paymentDestinations: [{ id: "d1", method: "YAPE_QR", label: "Yape", holder: "Tienda", phone: "999123456" }],
  }));
  assert.match(html, /role="tablist"/);
  assert.match(html, /role="tab"[^>]*>Mercado Pago</);
  assert.match(html, /role="tab"[^>]*>Yape o cuenta</);
});

test("without Mercado Pago the store's own Yape replaces the unavailable notice", () => {
  const html = render(fixture({
    status: "PREPARADO",
    shippingInfo: null,
    paymentCapabilities: { mercadoPago: false },
    paymentDestinations: [{ id: "d1", method: "YAPE_QR", label: "Yape", holder: "Tienda", phone: "999123456" }],
  }));
  assert.doesNotMatch(html, /Pago en línea no disponible|role="tablist"/);
});

test("without Mercado Pago nor own account the client is told to contact the store", () => {
  const html = render(fixture({ status: "PREPARADO", shippingInfo: null, paymentCapabilities: { mercadoPago: false } }));
  assert.match(html, /Pago en línea no disponible/);
});

test("a Mercado Pago payment awaiting the store hides checkout and shows it in validation", () => {
  const html = render(fixture({
    status: "PREPARADO",
    shippingInfo: null,
    paymentCapabilities: { mercadoPago: true },
    mercadoPagoInReview: 40,
  }));
  assert.match(html, /Pago de S\/ 40\.00 en validación por la tienda/);
  assert.doesNotMatch(html, /Pagar S\/ 40\.00 con/);
});

// Casos reales del rastreo: ORD-159373 (envío y pagos por validar) y ORD-162830 (descuentos por línea).
const item = (over) => ({ productName: "Producto", quantity: 1, unitPrice: 99, subtotal: 99, ...over });

test("shipping is broken down so the total adds up", () => {
  const html = render(fixture({
    status: "PREPARADO", shippingInfo: null, items: [item()],
    totals: { grandTotal: 109, totalPaid: 0, pendingAmount: 109, shippingTotal: 10 },
  }));
  assert.match(html, /Productos<\/span><span>S\/ 99\.00/);
  assert.match(html, /Envío<\/span><span>S\/ 10\.00/);
});

test("line discounts are visible", () => {
  const html = render(fixture({ items: [
    item({ quantity: 3, unitPrice: 118, subtotal: 198.99, discount: 155.01 }),
    item({ unitPrice: 39, subtotal: 0, discount: 39 }),
  ] }));
  assert.match(html, /Descuento: - S\/ 155\.01/);
  assert.match(html, /Descuento: - S\/ 39\.00/);
});

test("payments awaiting validation are discounted from the debt and keep the key locked", () => {
  const html = render(fixture({
    status: "PREPARADO", paymentCapabilities: { mercadoPago: true },
    totals: { grandTotal: 109, totalPaid: 0, pendingAmount: 109, inReview: 30 },
  }));
  assert.match(html, /Pago en revisión: S\/ 30\.00/);
  assert.match(html, /Saldo contraentrega<\/p><p[^>]*>S\/ 79\.00/);
  assert.match(html, /Clave de envío bloqueada/);
  assert.doesNotMatch(html, /TEST-SHIPPING-SECRET|con<span|Pago en línea no disponible/);
});

test("with the whole balance in review there is no debt nor payment offer", () => {
  const html = render(fixture({
    status: "PREPARADO", shippingInfo: null, paymentCapabilities: { mercadoPago: true },
    totals: { grandTotal: 109, totalPaid: 0, pendingAmount: 109, inReview: 109 },
  }));
  assert.match(html, /Pago en revisión: S\/ 109\.00/);
  assert.doesNotMatch(html, /Saldo contraentrega|Pendiente de pago|mercadopago|Pago en línea no disponible|destrucción/);
});

test("a delivered order never points to a courier code", () => {
  const html = render(fixture({ status: "ENTREGADO", hasDeliveryCode: true }));
  assert.doesNotMatch(html, /link que te enviamos por WhatsApp/);
});

test("shipping card shows the shipping code even while the key is blocked", () => {
  const html = render(fixture({ shippingInfo: { shippingCode: "TEST-SHIP-CODE" } }));
  assert.match(html, /Código de envío.*TEST-SHIP-CODE/);
  assert.match(html, /Clave de envío bloqueada/);
});

test("recompra is only requested when the backend advertises it", () => {
  const delivered = { status: "ENTREGADO" };
  assert.doesNotMatch(render(fixture(delivered)), /RECOMPRA-FLOW/);
  assert.match(render(fixture({ ...delivered, paymentCapabilities: { recompra: true } })), /RECOMPRA-FLOW/);
});

// Entrega validada: «Recibí» solo con la llave del link o los últimos 4 dígitos del celular.
test("«Recibí»: con la llave del link basta un toque; sin llave pide los 4 dígitos", () => {
  const data = fixture({ receiptConfirmation: { available: true, confirmedAt: null } });
  const withKey = render(data, null, "k=PRIVATE-KEY");
  assert.match(withKey, /Recibí mi pedido/);
  assert.doesNotMatch(withKey, /Últimos 4 dígitos de tu celular/);
  assert.doesNotMatch(withKey, /Confirmar que recibí mi pedido/, "no se duplica con el botón anterior");
  const noKey = render(data);
  assert.match(noKey, /Últimos 4 dígitos de tu celular/);
  assert.match(noKey, /disabled=""[^>]*>✓ Recibí mi pedido/, "sin dígitos no se envía");
});

test("«Recibí»: ya confirmado muestra la hora; sin entrega validada no cambia nada", () => {
  const done = render(fixture({ receiptConfirmation: { available: false, confirmedAt: "2026-12-07T19:40:00.000Z" } }), null, "k=X");
  assert.match(done, /Confirmaste que recibiste tu pedido/);
  assert.doesNotMatch(done, /Recibí mi pedido/);
  const legacy = render(fixture());
  assert.doesNotMatch(legacy, /receipt-confirm/);
});

test("«Recibí»: cuerpo con k o p, nunca vacío", () => {
  assert.deepEqual({ ...receiptConfirm.receiptBody("KEY", "") }, { k: "KEY" });
  assert.deepEqual({ ...receiptConfirm.receiptBody("", "5678") }, { p: "5678" });
  assert.equal(receiptConfirm.receiptBody("", "56"), null);
  assert.equal(receiptConfirm.receiptBody("", ""), null);
});
