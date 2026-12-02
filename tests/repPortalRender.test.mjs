import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

// Portal del repartidor (partes 1 y 2): renderiza la página real con el hook del portal simulado.
const require = createRequire(import.meta.url);
function load(filename, dependencies, globals = {}) {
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
    ...globals,
  });
  return exports;
}

const format = load("../src/components/repartidor/format.ts", {});
const orderCard = load("../src/components/repartidor/OrderCard.tsx", { "./format": format });
const offline = load("../src/components/repartidor/offline.ts", {});
const actions = load("../src/components/repartidor/actions.ts", {}, { FormData, Blob, atob });
const orderDetail = load("../src/components/repartidor/OrderDetail.tsx", { "./OrderCard": orderCard });
const failedSheet = load("../src/components/repartidor/FailedSheet.tsx", { "./actions": actions, "./format": format });
const codeSheet = load("../src/components/repartidor/CodeSheet.tsx", {});
let resource;
let hookArgs;
const page = load("../src/app/rep/[token]/page.tsx", {
  "next/navigation": { useParams: () => ({ token: "TEST_TOKEN_43_CHARS" }) },
  "@/components/repartidor/OrderCard": orderCard,
  "@/components/repartidor/OrderDetail": orderDetail,
  "@/components/repartidor/FailedSheet": failedSheet,
  "@/components/repartidor/CodeSheet": codeSheet,
  "@/components/repartidor/format": format,
  "@/components/repartidor/useRepPortal": {
    NOT_FOUND: "Este link no existe o ya no está disponible.",
    useRepPortal: (...args) => {
      hookArgs = args;
      return resource;
    },
  },
}).default;

function order(overrides = {}) {
  return {
    orderId: "o-1", orderNumber: "ORD-000005", itemsSummary: "1x Polo", customerName: "Cliente Prueba",
    dniMasked: "•••••678", phone: "987654321", address: "Av. Prueba 123 · Lima", note: "Tocar timbre",
    mapsUrl: "https://www.google.com/maps/search/?api=1&query=-12,-77", paymentType: "COD",
    advancePaid: null, amountToCollect: 65, status: "ASSIGNED", cancelled: false,
    failureReason: null, failureNote: null,
    code: { state: "ready", releaseStatus: "NONE", attemptsLeft: 5 }, deliveredVia: null,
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

function render(data, error = null, extra = {}) {
  resource = {
    data, loading: false, error, offline: false, savedAt: null, pending: 0, rejected: [],
    dismissRejected: () => {}, markFailed: async () => ({ kind: "sent" }), ...extra,
  };
  return renderToStaticMarkup(React.createElement(page));
}

test("usa el token de la URL y el backend real", () => {
  render(link());
  assert.deepEqual(hookArgs, ["TEST_TOKEN_43_CHARS", "http://unit.test"]);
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
  assert.match(html, /Ver detalle/);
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

// ---------------------------------------------------------------------------------------------------------------
// Parte 2: «No pude entregar» y uso sin señal
// ---------------------------------------------------------------------------------------------------------------

test("pedido no entregado: chip, motivo y nota; contador de no entregados", () => {
  const html = render(link({
    orders: [order({ status: "FAILED", failureReason: "NO_CONTESTA", failureNote: "Toqué 3 veces" }), order({ orderId: "o-2" })],
  }));
  assert.match(html, /No entregado/);
  assert.match(html, /No contesta · Toqué 3 veces/);
  assert.match(html, /0 de 2 entregados · 1 no entregado/);
});

test("sin conexión: aviso con la hora de los datos y acciones por enviar", () => {
  const html = render(link(), null, { offline: true, savedAt: "2026-12-02T19:32:00.000Z", pending: 1 });
  assert.match(html, /Sin conexión · datos de las 14:32 · 1 por enviar/);
});

test("rechazo al reintentar: se avisa con el pedido", () => {
  const html = render(link(), null, { rejected: ["ORD-000005: Este link ya no está activo."] });
  assert.match(html, /No se pudo registrar: ORD-000005: Este link ya no está activo\./);
});

function detail(overrides = {}) {
  return renderToStaticMarkup(React.createElement(orderDetail.default, {
    order: order(overrides), showCollectAmount: true, onBack: () => {}, onFailed: () => {},
    onEnterCode: () => {}, onRequestRelease: async () => ({ ok: true }), onDeliverReleased: async () => ({ ok: true }),
  }));
}

test("detalle: «No pude entregar» y «Confirmar entrega» con código", () => {
  const html = detail();
  assert.match(html, /Pedido ORD-000005/);
  assert.match(html, /No pude entregar/);
  assert.match(html, /Confirmar entrega/);
  assert.match(html, /El cliente no tiene su código/);
  assert.doesNotMatch(html, /intentos?\./);
  assert.match(detail({ status: "FAILED", failureReason: "RECHAZO" }), /Cambiar motivo de no entrega/);
  const done = detail({ status: "DELIVERED", deliveredVia: "CODE", code: { state: "used", releaseStatus: "NONE", attemptsLeft: 5 } });
  assert.doesNotMatch(done, /No pude entregar|Confirmar entrega/);
  assert.match(done, /Entrega registrada/);
  assert.match(done, /Confirmada con el código del cliente/);
});

// ---------------------------------------------------------------------------------------------------------------
// Parte 3: códigos de entrega
// ---------------------------------------------------------------------------------------------------------------

test("detalle: intentos que quedan tras un error", () => {
  assert.match(detail({ code: { state: "ready", releaseStatus: "NONE", attemptsLeft: 3 } }), /Te quedan 3 intentos\./);
  assert.match(detail({ code: { state: "ready", releaseStatus: "NONE", attemptsLeft: 1 } }), /Te queda 1 intento\./);
});

test("detalle: código bloqueado no deja escribir y ofrece pedir la liberación", () => {
  const html = detail({ code: { state: "locked", releaseStatus: "NONE", attemptsLeft: 0 } });
  assert.match(html, /Código bloqueado/);
  assert.match(html, /Pedir a la tienda que libere la entrega/);
  assert.doesNotMatch(html, /Confirmar entrega/);
});

test("detalle: esperando a la tienda, sin repetir el pedido; el código sigue sirviendo", () => {
  const html = detail({ code: { state: "ready", releaseStatus: "REQUESTED", attemptsLeft: 5 } });
  assert.match(html, /Esperando a la tienda/);
  assert.match(html, /Confirmar entrega/);
  assert.doesNotMatch(html, /El cliente no tiene su código/);
});

test("detalle: liberado por la tienda muestra «Entregar (liberado por la tienda)»", () => {
  const html = detail({ code: { state: "ready", releaseStatus: "APPROVED", attemptsLeft: 5 } });
  assert.match(html, /La tienda liberó esta entrega/);
  assert.match(html, /Entregar \(liberado por la tienda\)/);
  assert.doesNotMatch(html, /Confirmar entrega|El cliente no tiene su código/);
  const done = detail({ status: "DELIVERED", deliveredVia: "OWNER_RELEASE", code: { state: "ready", releaseStatus: "APPROVED", attemptsLeft: 5 } });
  assert.match(done, /Liberada por la tienda, sin código/);
});

test("detalle: rechazo de la tienda y pedido sin código", () => {
  assert.match(detail({ code: { state: "ready", releaseStatus: "REJECTED", attemptsLeft: 5 } }), /La tienda no liberó la entrega/);
  const missing = detail({ code: { state: "missing", releaseStatus: "NONE", attemptsLeft: 5 } });
  assert.match(missing, /Este pedido no tiene código/);
  assert.doesNotMatch(missing, /Confirmar entrega/);
});

test("hoja del código: 4 casillas numéricas y botón «Confirmar entrega»", () => {
  const html = renderToStaticMarkup(React.createElement(codeSheet.default, {
    order: order(), onClose: () => {}, onSubmit: async () => ({ ok: true }), onDelivered: () => {},
  }));
  assert.equal(html.match(/inputMode="numeric"|inputmode="numeric"/g)?.length, 4);
  assert.match(html, /Dígito 1 de 4/);
  assert.match(html, /ORD-000005 · Cliente Prueba/);
  assert.match(html, /Confirmar entrega/);
  assert.equal(codeSheet.onlyDigits("7 2-8 4 9"), "7284");
});

test("acciones del código: JSON con Idempotency-Key, URLs y mensajes del servidor", async () => {
  assert.equal(actions.codeActionUrl("http://api", "TOK", "validar", "o-1"), "http://api/rep/TOK/validar");
  assert.equal(actions.codeActionUrl("http://api", "TOK", "release-request", "o-1"), "http://api/rep/TOK/orders/o-1/release-request");
  assert.equal(actions.codeActionUrl("http://api", "TOK", "deliver-released", "o 1"), "http://api/rep/TOK/orders/o%201/deliver-released");
  let call;
  const ok = await actions.postJson(async (url, init) => {
    call = { url, init };
    return new Response(JSON.stringify({ status: "DELIVERED", deliveredVia: "CODE" }), { status: 200 });
  }, "http://api/rep/TOK/validar", "key-1", { orderId: "o-1", codigo: "0427" });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.deliveredVia, "CODE");
  assert.equal(call.init.headers["Idempotency-Key"], "key-1");
  assert.equal(call.init.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(call.init.body), { orderId: "o-1", codigo: "0427" });
  const wrong = await actions.postJson(async () => new Response(JSON.stringify({ message: "Código incorrecto. Te quedan 4 intentos." }), { status: 422 }), "u", "k", {});
  assert.deepEqual({ ...wrong }, { ok: false, status: 422, message: "Código incorrecto. Te quedan 4 intentos." });
  const noSignal = await actions.postJson(async () => { throw new TypeError("Failed to fetch"); }, "u", "k", null);
  assert.equal(noSignal.status, 0);
  assert.equal(noSignal.message, actions.NEED_SIGNAL);
  const down = await actions.postJson(async () => new Response("", { status: 502 }), "u", "k", null);
  assert.doesNotMatch(down.message, /Exception|502/);
  const hidden = await actions.postJson(async () => new Response(JSON.stringify({ message: "Conflict Exception" }), { status: 409 }), "u", "k", null);
  assert.doesNotMatch(hidden.message, /Exception/);
});

test("hoja «No pude entregar»: 5 motivos, nota y foto", () => {
  const html = renderToStaticMarkup(React.createElement(failedSheet.default, {
    order: order(), onClose: () => {}, onSubmit: async () => ({ kind: "sent" }), onDone: () => {},
  }));
  for (const label of ["No contesta", "Dirección errada", "Rechazó el pedido", "Pidió reprogramar", "Otro motivo"]) {
    assert.match(html, new RegExp(label));
  }
  assert.match(html, /Tomar o elegir foto/);
  assert.match(html, /Registrar no entregado/);
});

function memoryStore() {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
}

test("caché sin señal: guarda, lee y olvida al anularse el link", () => {
  const store = memoryStore();
  offline.saveCachedLink(store, "T", link(), new Date("2026-12-02T19:32:00Z"));
  assert.equal(offline.readCachedLink(store, "T").savedAt, "2026-12-02T19:32:00.000Z");
  offline.saveQueue(store, "T", [{ key: "k" }]);
  offline.forgetLink(store, "T");
  assert.equal(offline.readCachedLink(store, "T"), null);
  assert.equal(offline.readQueue(store, "T").length, 0);
});

test("cola: si la foto no cabe, guarda la acción sin foto", () => {
  const store = memoryStore();
  const setItem = store.setItem;
  store.setItem = (k, v) => { if (v.includes("data:image")) throw new Error("QuotaExceeded"); setItem(k, v); };
  offline.saveQueue(store, "T", [{ key: "k", photo: "data:image/jpeg;base64,AAAA" }]);
  assert.equal(offline.readQueue(store, "T")[0].photo, null);
});

test("lo hecho sin señal se ve al instante como «Por enviar»; un entregado no cambia", () => {
  const orders = [order(), order({ orderId: "o-2", status: "DELIVERED" })];
  const queue = [
    { type: "FAILED", key: "k1", orderId: "o-1", reason: "RECHAZO", note: "x" },
    { type: "FAILED", key: "k2", orderId: "o-1", reason: "NO_CONTESTA", note: null },
    { type: "FAILED", key: "k3", orderId: "o-2", reason: "NO_CONTESTA", note: null },
  ];
  const [first, second] = offline.applyQueue(orders, queue);
  assert.equal(first.status, "FAILED");
  assert.equal(first.failureReason, "NO_CONTESTA");
  assert.equal(first.pendingSync, true);
  assert.equal(second.status, "DELIVERED");
  const html = renderToStaticMarkup(React.createElement(orderCard.default, { order: first, showCollectAmount: true }));
  assert.match(html, /Por enviar/);
});

test("envío: Idempotency-Key, multipart y clasificación de la respuesta", async () => {
  const action = { type: "FAILED", key: "11111111-2222-4333-8444-555555555555", orderId: "o-1", orderNumber: "ORD-1",
    reason: "OTRO", note: "Portón cerrado", photo: "data:image/jpeg;base64,/9j/AA==" };
  let call;
  const ok = await actions.sendAction(async (url, init) => { call = { url, init }; return new Response("{}", { status: 200 }); },
    "http://api", "TOK", action);
  assert.deepEqual({ ...ok }, { kind: "sent" });
  assert.equal(call.url, "http://api/rep/TOK/orders/o-1/failed");
  assert.equal(call.init.headers["Idempotency-Key"], action.key);
  assert.equal(call.init.body.get("reason"), "OTRO");
  assert.equal(call.init.body.get("note"), "Portón cerrado");
  assert.equal(call.init.body.get("photo").type, "image/jpeg");
  const offlineResult = await actions.sendAction(async () => { throw new TypeError("Failed to fetch"); }, "http://api", "TOK", action);
  assert.deepEqual({ ...offlineResult }, { kind: "retry" });
  const down = await actions.sendAction(async () => new Response("", { status: 503 }), "http://api", "TOK", action);
  assert.deepEqual({ ...down }, { kind: "retry" });
  const rejected = await actions.sendAction(
    async () => new Response(JSON.stringify({ message: "Este link ya no está activo." }), { status: 409 }), "http://api", "TOK", action);
  assert.deepEqual({ ...rejected }, { kind: "rejected", message: "Este link ya no está activo." });
  const hidden = await actions.sendAction(
    async () => new Response(JSON.stringify({ message: "Bad Request Exception" }), { status: 400 }), "http://api", "TOK", action);
  assert.equal(hidden.kind, "rejected");
  assert.doesNotMatch(hidden.message, /Exception/);
});
