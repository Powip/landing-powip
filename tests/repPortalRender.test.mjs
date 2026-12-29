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
const cambioTag = load("../src/components/repartidor/CambioTag.tsx", {});
const orderCard = load("../src/components/repartidor/OrderCard.tsx", { "./CambioTag": cambioTag, "./format": format });
const offline = load("../src/components/repartidor/offline.ts", {});
const actions = load("../src/components/repartidor/actions.ts", {}, { FormData, Blob, atob });
const photoMeta = load("../src/components/repartidor/photoMeta.ts", {}, { WeakMap, Promise, Number, Date, setTimeout, clearTimeout });
const payToBlock = load("../src/components/repartidor/PayToBlock.tsx", { "./format": format });
const photoPicker = load("../src/components/repartidor/PhotoPicker.tsx", { "./actions": actions, "./photoMeta": photoMeta });
const recojoBlock = load("../src/components/repartidor/RecojoBlock.tsx", { "./PhotoPicker": photoPicker });
const faltanteBlock = load("../src/components/repartidor/FaltanteBlock.tsx", { "./format": format });
const orderDetail = load("../src/components/repartidor/OrderDetail.tsx", {
  "./OrderCard": orderCard, "./format": format, "./PayToBlock": payToBlock, "./RecojoBlock": recojoBlock, "./FaltanteBlock": faltanteBlock,
});
const photoFailures = load("../src/components/repartidor/photoFailures.ts", {});
const deliveredPhoto = load("../src/components/repartidor/DeliveredPhoto.tsx", { "./PhotoPicker": photoPicker });
const failedSheet = load("../src/components/repartidor/FailedSheet.tsx", { "./PhotoPicker": photoPicker, "./format": format });
const deliveryPhotoField = load("../src/components/repartidor/DeliveryPhotoField.tsx", { "./PhotoPicker": photoPicker });
const codeSheet = load("../src/components/repartidor/CodeSheet.tsx", { "./DeliveryPhotoField": deliveryPhotoField });
const releasedSheet = load("../src/components/repartidor/ReleasedSheet.tsx", { "./DeliveryPhotoField": deliveryPhotoField });
const collectSheet = load("../src/components/repartidor/CollectSheet.tsx", {
  "./PhotoPicker": photoPicker, "./format": format, "./PayToBlock": payToBlock,
});
const depositSheet = load("../src/components/repartidor/DepositSheet.tsx", {
  "./PhotoPicker": photoPicker, "./format": format, "./PayToBlock": payToBlock, "./CollectSheet": collectSheet,
});
const closeDaySheet = load("../src/components/repartidor/CloseDaySheet.tsx", { "./format": format });
let resource;
let hookArgs;
const page = load("../src/app/rep/[token]/page.tsx", {
  "next/navigation": { useParams: () => ({ token: "TEST_TOKEN_43_CHARS" }) },
  "@/components/repartidor/OrderCard": orderCard,
  "@/components/repartidor/OrderDetail": orderDetail,
  "@/components/repartidor/FailedSheet": failedSheet,
  "@/components/repartidor/CodeSheet": codeSheet,
  "@/components/repartidor/ReleasedSheet": releasedSheet,
  "@/components/repartidor/CollectSheet": collectSheet,
  "@/components/repartidor/CloseDaySheet": closeDaySheet,
  "@/components/repartidor/DepositSheet": depositSheet,
  "@/components/repartidor/DeliveredPhoto": deliveredPhoto,
  "@/components/repartidor/RecojoBlock": recojoBlock,
  "@/components/repartidor/PhotoPicker": photoPicker,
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
    needsCollection: false, uncoveredAmount: 0, driverPayments: [],
    ...overrides,
  };
}

function link(overrides = {}) {
  return {
    label: "OLV-02DIC", businessName: "Tienda Prueba", driverName: "Carlos", courierName: "Olva Courier",
    active: true, status: "ACTIVE", expiresAt: new Date(Date.now() + 3600_000).toISOString(), locked: false,
    config: { showCollectAmount: true, allowVoucher: true, allowCash: true, requireDeliveryPhoto: false },
    totals: { orders: 2, delivered: 1 }, closing: null,
    orders: [order(), order({ orderId: "o-2", orderNumber: "ORD-000006", paymentType: "PREPAID", amountToCollect: null, status: "DELIVERED" })],
    ...overrides,
  };
}

function render(data, error = null, extra = {}) {
  resource = {
    data, loading: false, error, offline: false, savedAt: null, pending: 0, photosPending: 0, rejected: [],
    retryPhotos: () => {}, addPhoto: async () => {}, reportPhotoFailure: () => {},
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
    order: order(overrides), showCollectAmount: true, allowVoucher: true, allowCash: true, onCollect: () => {},
    onBack: () => {}, onFailed: () => {},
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

test("detalle: liberado por la tienda con cobro pendiente no deja entregar y dice por qué", () => {
  const html = detail({ code: { state: "ready", attemptsLeft: 5, releaseStatus: "APPROVED" }, needsCollection: true, uncoveredAmount: 50 });
  assert.match(html, /disabled=""[^>]*>(?:(?!<button).)*Entregar \(liberado por la tienda\)/);
  assert.match(html, /Primero registra el cobro/);
});

test("detalle: rechazo de la tienda y pedido sin código", () => {
  assert.match(detail({ code: { state: "ready", releaseStatus: "REJECTED", attemptsLeft: 5 } }), /La tienda no liberó la entrega/);
  const missing = detail({ code: { state: "missing", releaseStatus: "NONE", attemptsLeft: 5 } });
  assert.match(missing, /Este pedido no tiene código/);
  assert.doesNotMatch(missing, /Confirmar entrega/);
});

// ---------------------------------------------------------------------------------------------------------------
// Código de entrega opcional (ajuste por empresa)
// ---------------------------------------------------------------------------------------------------------------

function detailNoCode(overrides = {}, props = {}) {
  return renderToStaticMarkup(React.createElement(orderDetail.default, {
    order: order(overrides), showCollectAmount: true, allowVoucher: true, allowCash: true, onCollect: () => {},
    onBack: () => {}, onFailed: () => {},
    onEnterCode: () => {}, onRequestRelease: async () => ({ ok: true }), onDeliverReleased: async () => ({ ok: true }),
    requireCode: false, onDeliverNoCode: () => {}, ...props,
  }));
}

test("sin código: «Confirmar entrega» queda y desaparecen «El cliente no tiene su código» y los avisos de código", () => {
  const html = detailNoCode();
  assert.match(html, /Confirmar entrega/);
  assert.match(html, /No pude entregar/);
  assert.doesNotMatch(html, /El cliente no tiene su código|Código bloqueado|Te quedan|Esperando a la tienda/);
  const locked = detailNoCode({ code: { state: "locked", releaseStatus: "NONE", attemptsLeft: 0 } });
  assert.match(locked, /Confirmar entrega/);
  assert.doesNotMatch(locked, /Código bloqueado|Pedir a la tienda que libere/);
  const missing = detailNoCode({ code: { state: "missing", releaseStatus: "NONE", attemptsLeft: 5 } });
  assert.match(missing, /Confirmar entrega/);
  assert.doesNotMatch(missing, /Este pedido no tiene código/);
});

test("sin código: el cobro sigue siendo obligatorio (botón bloqueado y «Primero registra el cobro»)", () => {
  const html = detailNoCode({ needsCollection: true, uncoveredAmount: 65 });
  assert.match(html, /Cobrar S\/ 65\.00/);
  assert.match(html, /Primero registra el cobro/);
  assert.match(html, /<button[^>]*disabled[^>]*>(?:(?!<\/button>)[\s\S])*Confirmar entrega/);
});

test("con código (por defecto) el detalle no cambia aunque llegue requireCode:true", () => {
  const html = detailNoCode({}, { requireCode: true });
  assert.match(html, /El cliente no tiene su código/);
  assert.match(html, /Confirmar entrega/);
});

test("sin código: pedido entregado dice que se entregó sin código", () => {
  const done = detailNoCode({ status: "DELIVERED", deliveredVia: "NO_CODE", code: { state: "used", releaseStatus: "NONE", attemptsLeft: 5 } });
  assert.match(done, /Entregada sin código: la tienda no lo pide/);
  assert.doesNotMatch(done, /Confirmada con el código del cliente/);
});

test("sin código: la página muestra «Confirmar entrega» al abrir el pedido y sigue pidiendo código si el ajuste no llega", () => {
  const off = render(link({ config: { showCollectAmount: true, allowVoucher: true, allowCash: true, requireDeliveryPhoto: false, requireDeliveryCode: false } }));
  assert.doesNotMatch(off, /código/i);
  const on = render(link({ config: { showCollectAmount: true, allowVoucher: true, allowCash: true, requireDeliveryPhoto: false } }));
  assert.doesNotMatch(on, /Confirmar entrega/);
});

test("sin código: la hoja de foto se llama «Confirmar entrega» y no habla de liberación", () => {
  const html = renderToStaticMarkup(React.createElement(releasedSheet.default, {
    order: order(), onClose: () => {}, onSubmit: async () => ({ ok: true }), onDelivered: () => {}, noCodeRequired: true,
  }));
  assert.match(html, /<h2[^>]*>Confirmar entrega<\/h2>/);
  assert.doesNotMatch(html, /Entregar sin código/);
  assert.match(html, /Foto de la entrega \(obligatoria\)/);
});

test("sin código: la acción usa la ruta deliver-no-code del servidor", () => {
  assert.equal(actions.codeActionUrl("http://api", "TOK", "deliver-no-code", "o-1"), "http://api/rep/TOK/orders/o-1/deliver-no-code");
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

test("foto de entrega obligatoria: el código y el botón quedan bloqueados hasta tomarla", () => {
  const html = renderToStaticMarkup(React.createElement(codeSheet.default, {
    order: order(), onClose: () => {}, onSubmit: async () => ({ ok: true }), onDelivered: () => {},
  }));
  assert.match(html, /Foto de la entrega \(obligatoria\)/);
  assert.match(html, /Tomar foto[\s\S]*Elegir de galería[\s\S]*No puedo tomar la foto/);
  assert.equal(html.match(/<input[^>]*type="text"[^>]*disabled/g)?.length, 4);
  assert.match(html, /<button[^>]*disabled[^>]*>Confirmar entrega|<button[^>]*disabled=""[^>]*>[^<]*Confirmar entrega/);
  const released = renderToStaticMarkup(React.createElement(releasedSheet.default, {
    order: order(), onClose: () => {}, onSubmit: async () => ({ ok: true }), onDelivered: () => {},
  }));
  assert.match(released, /Entregar sin código/);
  assert.match(released, /Foto de la entrega \(obligatoria\)/);
  assert.match(released, /disabled/);
});

test("postForm: multipart con foto, campos e Idempotency-Key; sin señal avisa", async () => {
  let call;
  const photo = new Blob(["x"], { type: "image/jpeg" });
  const ok = await actions.postForm(async (url, init) => {
    call = { url, init };
    return new Response(JSON.stringify({ status: "DELIVERED" }), { status: 200 });
  }, "http://api/rep/TOK/validar", "key-9", { orderId: "o-1", codigo: "0427" }, photo);
  assert.equal(ok.ok, true);
  assert.equal(call.init.headers["Idempotency-Key"], "key-9");
  assert.equal(call.init.headers["Content-Type"], undefined);
  assert.equal(call.init.body.get("codigo"), "0427");
  assert.equal(call.init.body.get("orderId"), "o-1");
  assert.ok(call.init.body.get("photo"));
  const noSignal = await actions.postForm(async () => { throw new TypeError("Failed to fetch"); }, "u", "k", {}, photo);
  assert.equal(noSignal.status, 0);
  const noPhoto = await actions.postForm(async () => new Response(JSON.stringify({ message: "Toma la foto de la entrega para confirmarla." }), { status: 400 }), "u", "k", {}, photo);
  assert.equal(noPhoto.message, "Toma la foto de la entrega para confirmarla.");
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
  assert.match(html, /Tomar foto[\s\S]*Elegir de galería/);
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

test("parte 4: con saldo sin cubrir pide cobrar antes del código", () => {
  const html = detail({ needsCollection: true, uncoveredAmount: 65 });
  assert.match(html, /Cobrar S\/ 65\.00/);
  assert.match(html, /Me pagó en efectivo/);
  assert.match(html, /Me pagó con Yape\/Plin \(subir foto\)/);
  assert.match(html, /Primero registra el cobro\./);
  assert.match(html, /<button[^>]*disabled=""[^>]*>.*?Confirmar entrega/);
  const hidden = detail({ needsCollection: true, uncoveredAmount: null });
  const hiddenSection = hidden.slice(hidden.indexOf("data-testid=\"rep-collect\""));
  assert.match(hiddenSection, /Cobra al cliente/);
  assert.doesNotMatch(hiddenSection, /Cobrar S\//);
  const onlyCash = renderToStaticMarkup(React.createElement(orderDetail.default, {
    order: order({ needsCollection: true, uncoveredAmount: 65 }), showCollectAmount: true, allowVoucher: false, allowCash: true,
    onCollect: () => {}, onBack: () => {}, onFailed: () => {}, onEnterCode: () => {},
    onRequestRelease: async () => ({ ok: true }), onDeliverReleased: async () => ({ ok: true }),
  }));
  assert.doesNotMatch(onlyCash, /Yape\/Plin/);
});

test("parte 4: cobros registrados con su estado; sin saldo ya se puede confirmar", () => {
  const html = detail({
    driverPayments: [
      { kind: "VOUCHER", method: "YAPE", amount: 40, status: "PENDING" },
      { kind: "CASH", method: "EFECTIVO", amount: 25, status: "PENDING" },
    ],
  });
  assert.match(html, /Voucher enviado S\/ 40\.00 · por validar/);
  assert.match(html, /Efectivo S\/ 25\.00 · por validar/);
  assert.doesNotMatch(html, /Me pagó en efectivo|Primero registra el cobro/);
  const rejected = detail({ needsCollection: true, uncoveredAmount: 40, driverPayments: [{ kind: "VOUCHER", method: "PLIN", amount: 40, status: "REJECTED" }] });
  assert.match(rejected, /Voucher S\/ 40\.00 · rechazado/);
  assert.match(rejected, /rechazó un cobro anterior/);
  const card = renderToStaticMarkup(React.createElement(orderCard.default, {
    order: order({ driverPayments: [{ kind: "CASH", method: "EFECTIVO", amount: 65, status: "PENDING" }] }), showCollectAmount: true,
  }));
  assert.match(card, /Cobro por validar/);
});

test("hoja de cobro: voucher con medio, monto, cámara y «Enviar»; efectivo con monto", () => {
  const props = { order: order({ needsCollection: true, uncoveredAmount: 65 }), onClose: () => {}, onSubmit: async () => ({ kind: "sent" }), onDone: () => {} };
  const voucher = renderToStaticMarkup(React.createElement(collectSheet.default, { ...props, kind: "VOUCHER" }));
  for (const label of ["Yape", "Plin", "Transferencia", "Foto del voucher", "Tomar foto", "Elegir de galería", "Enviar"]) assert.match(voucher, new RegExp(label));
  assert.match(voucher, /accept="image\/\*"/);
  assert.match(voucher, /capture="environment"/);
  assert.match(voucher, /value="65"/);
  const cash = renderToStaticMarkup(React.createElement(collectSheet.default, { ...props, kind: "CASH" }));
  assert.match(cash, /Me pagó en efectivo/);
  assert.match(cash, /Registrar efectivo/);
  assert.doesNotMatch(cash, /capture=/);
  const hidden = renderToStaticMarkup(React.createElement(collectSheet.default, { ...props, kind: "CASH", order: order({ needsCollection: true, uncoveredAmount: null }) }));
  assert.doesNotMatch(hidden, /collect-amount/);
  assert.equal(collectSheet.parseAmount("49,90"), 49.9);
  assert.equal(collectSheet.parseAmount("0"), null);
  assert.equal(collectSheet.parseAmount("1.234"), null);
  assert.equal(collectSheet.parseAmount(""), null);
});

test("parte 4: voucher en multipart con foto y efectivo en JSON, ambos con Idempotency-Key", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response("{}", { status: 200 }); };
  const voucher = { type: "VOUCHER", key: "v-key", orderId: "o-1", orderNumber: "ORD-1", method: "PLIN", amount: 40,
    photo: "data:image/jpeg;base64,/9j/AA==" };
  const cash = { type: "CASH", key: "c-key", orderId: "o-1", orderNumber: "ORD-1", method: null, amount: null, photo: null };
  await actions.sendAction(fetchImpl, "http://api", "TOK", voucher);
  await actions.sendAction(fetchImpl, "http://api", "TOK", cash);
  assert.equal(calls[0].url, "http://api/rep/TOK/orders/o-1/voucher");
  assert.equal(calls[0].init.headers["Idempotency-Key"], "v-key");
  assert.equal(calls[0].init.body.get("method"), "PLIN");
  assert.equal(calls[0].init.body.get("amount"), "40");
  assert.equal(calls[0].init.body.get("file").type, "image/jpeg");
  assert.equal(calls[1].url, "http://api/rep/TOK/orders/o-1/cash");
  assert.equal(calls[1].init.headers["Content-Type"], "application/json");
  assert.equal(calls[1].init.body, "{}");
  assert.equal(actions.actionBody({ ...cash, amount: 12.5 }), '{"amount":12.5}');
});

test("parte 4: cobro guardado sin señal se ve como «por enviar» y cubre el saldo", () => {
  const [partial] = offline.applyQueue([order({ needsCollection: true, uncoveredAmount: 65 })], [
    { type: "CASH", key: "k1", orderId: "o-1", method: null, amount: 40, photo: null },
  ]);
  assert.equal(partial.needsCollection, true);
  assert.equal(partial.uncoveredAmount, 25);
  assert.equal(partial.pendingSync, true);
  assert.deepEqual({ ...partial.driverPayments[0] }, { kind: "CASH", method: "EFECTIVO", amount: 40, status: "QUEUED" });
  const [full] = offline.applyQueue([order({ needsCollection: true, uncoveredAmount: 65 })], [
    { type: "VOUCHER", key: "k2", orderId: "o-1", method: "YAPE", amount: null, photo: "data:image/jpeg;base64,AA" },
  ]);
  assert.equal(full.needsCollection, false);
  assert.equal(full.driverPayments[0].amount, 65);
  const hiddenAmounts = offline.applyQueue([order({ needsCollection: true, uncoveredAmount: null })], [
    { type: "CASH", key: "k3", orderId: "o-1", method: null, amount: null, photo: null },
  ])[0];
  assert.equal(hiddenAmounts.needsCollection, false);
  const html = renderToStaticMarkup(React.createElement(orderDetail.default, {
    order: partial, showCollectAmount: true, allowVoucher: true, allowCash: true, onCollect: () => {}, onBack: () => {},
    onFailed: () => {}, onEnterCode: () => {}, onRequestRelease: async () => ({ ok: true }), onDeliverReleased: async () => ({ ok: true }),
  }));
  assert.match(html, /Efectivo S\/ 40\.00 · por enviar/);
  assert.match(html, /Cobrar S\/ 25\.00/);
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
  assert.deepEqual({ ...offlineResult }, { kind: "retry", status: 0 });
  const down = await actions.sendAction(async () => new Response("", { status: 503 }), "http://api", "TOK", action);
  assert.deepEqual({ ...down }, { kind: "retry", status: 503 });
  const rejected = await actions.sendAction(
    async () => new Response(JSON.stringify({ message: "Este link ya no está activo." }), { status: 409 }), "http://api", "TOK", action);
  assert.deepEqual({ ...rejected }, { kind: "rejected", message: "Este link ya no está activo.", status: 409 });
  const hidden = await actions.sendAction(
    async () => new Response(JSON.stringify({ message: "Bad Request Exception" }), { status: 400 }), "http://api", "TOK", action);
  assert.equal(hidden.kind, "rejected");
  assert.doesNotMatch(hidden.message, /Exception/);
});

test("pedido reasignado o devuelto a preparado mientras no había señal: el 404 se descarta con aviso, sin reintentar", async () => {
  const action = { type: "FAILED", key: "11111111-2222-4333-8444-555555555555", orderId: "o-1", orderNumber: "ORD-1",
    reason: "OTRO", note: null, photo: null };
  const stale = await actions.sendAction(
    async () => new Response(JSON.stringify({ message: "Este pedido no está en tu ruta." }), { status: 404 }), "http://api", "TOK", action);
  assert.deepEqual({ ...stale }, { kind: "rejected", message: "Este pedido no está en tu ruta.", status: 404 });
});

// Parte 5: cierre del día.
const cashPaid = (amount, status = "PENDING") => ({ kind: "CASH", method: "EFECTIVO", amount, status });

test("parte 5: «Finalizar ruta» aparece tras una entrega y exige señal y cola vacía", () => {
  assert.match(render(link()), /Finalizar ruta y cerrar el día/);
  const none = render(link({ orders: [order()] }));
  assert.doesNotMatch(none, /Finalizar ruta/);
  const offlineHtml = render(link(), null, { offline: true });
  assert.match(offlineHtml, /Necesitas señal para cerrar el día/);
  assert.match(offlineHtml, /disabled=""[^>]*>[^<]*<svg[^>]*lucide-flag/);
  assert.match(render(link(), null, { pending: 1 }), /Espera a que se envíen tus acciones guardadas/);
});

test("parte 5: link cerrado muestra «¡Ruta completada!» con cifras y sin clientes", () => {
  const closing = { closedBy: "DRIVER", closedAt: "2026-12-02T20:00:00Z", delivered: 4, failed: 1, pending: 1, cashExpected: 90.3, cashDeclared: 80 };
  const html = render(link({ active: false, status: "CLOSED", orders: [], closing }));
  assert.match(html, /¡Ruta completada!/);
  assert.match(html, /4 entregas confirmadas hoy/);
  assert.match(html, /Efectivo entregado/);
  assert.match(html, /S\/ 80\.00/);
  assert.match(html, /Tienda Prueba · Powip/);
  assert.doesNotMatch(html, /Cliente Prueba|Link no disponible/);
  const byStore = render(link({ active: false, status: "CLOSED", orders: [], closing: { ...closing, closedBy: "USER", delivered: 1, cashDeclared: null } }));
  assert.match(byStore, /La tienda cerró el día/);
  assert.match(byStore, /1 entrega confirmada hoy/);
  assert.doesNotMatch(byStore, /Efectivo entregado/);
  assert.match(render(link({ active: false, status: "EXPIRED", orders: [], closing: { ...closing, closedBy: "SYSTEM" } })), /El link venció/);
  // Anulado: sigue «Link no disponible» (no tiene cierre).
  assert.match(render(link({ active: false, status: "CANCELLED", orders: [], closing: null })), /La tienda anuló este link/);
});

test("parte 5: resumen del cierre con las mismas cuentas que el servidor", () => {
  const data = link({
    orders: [
      order({ status: "DELIVERED", driverPayments: [cashPaid(50), cashPaid(40.3, "PAID"), cashPaid(10, "REJECTED")] }),
      order({ orderId: "o-2", status: "FAILED", driverPayments: [{ kind: "VOUCHER", method: "YAPE", amount: 20, status: "PENDING" }] }),
      order({ orderId: "o-3", status: "ASSIGNED" }),
    ],
  });
  assert.deepEqual({ ...closeDaySheet.closeDaySummary(data) }, { delivered: 1, failed: 1, pending: 1, hasCash: true, cashExpected: 90.3, vouchersPending: 1, direct: 20 });
  const hidden = closeDaySheet.closeDaySummary(link({ orders: [order({ status: "DELIVERED", driverPayments: [cashPaid(null)] })] }));
  assert.equal(hidden.hasCash, true);
  assert.equal(hidden.cashExpected, null);
  assert.equal(closeDaySheet.closeDaySummary(link()).hasCash, false);
  assert.equal(closeDaySheet.parseCash("0"), 0);
  assert.equal(closeDaySheet.parseCash("80,5"), 80.5);
  assert.equal(closeDaySheet.parseCash("-1"), null);
  assert.equal(closeDaySheet.parseCash("1.234"), null);
});

test("parte 5: hoja de cierre con efectivo precargado y confirmación de pendientes", () => {
  const data = link({ orders: [order({ status: "DELIVERED", driverPayments: [cashPaid(50), cashPaid(40.3)] }), order({ orderId: "o-3" })] });
  const html = renderToStaticMarkup(React.createElement(closeDaySheet.default, { link: data, onClose: () => {}, onSubmit: async () => ({ ok: true }) }));
  for (const label of ["Cerrar el día", "Resumen de tu ruta", "Efectivo cobrado", "S/ 90\.30", "Efectivo que entregas a la tienda", "El pedido sin entregar vuelve conmigo"]) {
    assert.match(html, new RegExp(label));
  }
  assert.match(html, /value="90\.30"/);
  assert.match(html, /type="checkbox"/);
  // Sin confirmar el pendiente no deja cerrar.
  assert.match(html, /disabled=""[^>]*>[^<]*<svg[^>]*lucide-flag/);
  const allDone = link({ orders: [order({ status: "DELIVERED" }), order({ orderId: "o-2", status: "FAILED" })] });
  const noCash = renderToStaticMarkup(React.createElement(closeDaySheet.default, { link: allDone, onClose: () => {}, onSubmit: async () => ({ ok: true }) }));
  assert.doesNotMatch(noCash, /close-cash|type="checkbox"/);
  assert.doesNotMatch(noCash, /disabled=""[^>]*>[^<]*<svg[^>]*lucide-flag/);
});

test("parte 5: cierre en JSON sin campos vacíos", () => {
  assert.equal(actions.closeDayUrl("http://api", "T K"), "http://api/rep/T%20K/close");
  assert.deepEqual({ ...actions.closeDayBody({ cashDeclared: 80, note: "  vuelto de más ", confirmPending: true }) }, { cashDeclared: 80, note: "vuelto de más", confirmPending: true });
  assert.deepEqual({ ...actions.closeDayBody({ cashDeclared: null, note: "  ", confirmPending: false }) }, {});
  assert.deepEqual({ ...actions.closeDayBody({ cashDeclared: 0, note: null, confirmPending: false }) }, { cashDeclared: 0 });
});

// Entrega validada: solo links con revisión de la tienda (reviewMode). Sin reviewMode todo sigue igual.
const payTo = {
  destinations: [
    { id: "yape-1", method: "YAPE_QR", label: "Yape tienda", holder: "Tienda Prueba SAC", phone: "999111222", bank: null,
      accountNumber: null, cci: null, qrUrl: null },
    { id: "bcp-1", method: "TRANSFERENCIA", label: "BCP soles", holder: "Tienda Prueba SAC", phone: null, bank: "BCP",
      accountNumber: "191-0000000-0-00", cci: null, qrUrl: null },
  ],
  whatsapp: "987000111",
  mercadoPago: true,
};
const deposit = (overrides = {}) => ({ cashExpected: 0, deposited: 0, approved: 0, missing: 0, deposits: [], ...overrides });

test("entrega validada: «Cobrar» es solo lo que falta; lo ya cobrado va «por validar» (caso ORD-164742)", () => {
  const paid = order({
    amountToCollect: 115, uncoveredAmount: 0, pendingDriverAmount: 115, needsCollection: false,
    driverPayments: [{ kind: "VOUCHER", method: "YAPE", amount: 115, status: "PENDING" }],
  });
  const before = render(link({ orders: [paid] }));
  assert.match(before, /Cobrar S\/ 115\.00/, "sin revisión no cambia nada");
  const after = render(link({ reviewMode: "DOUBLE_CHECK", payTo, cashDeposit: deposit(), orders: [paid] }));
  assert.doesNotMatch(after, /Cobrar S\/ 115\.00/);
  assert.match(after, /Ya cobraste S\/ 115\.00 · la tienda lo valida/);
  const nothing = render(link({ reviewMode: "DOUBLE_CHECK", orders: [order({ amountToCollect: 0, uncoveredAmount: 0, pendingDriverAmount: 0 })] }));
  assert.match(nothing, /Nada por cobrar/);
});

test("entrega validada: entregado queda «por validar»; no conforme vuelve con el motivo de la tienda", () => {
  const html = render(link({
    reviewMode: "DOUBLE_CHECK",
    orders: [
      order({ status: "DELIVERED", deliveredVia: "CODE", reviewStatus: "PENDING" }),
      order({ orderId: "o-2", orderNumber: "ORD-000006", status: "FAILED", failureReason: "STORE_REJECTED", reviewStatus: "REJECTED", reviewReason: "No es la casa" }),
      order({ orderId: "o-3", orderNumber: "ORD-000007", status: "DELIVERED", reviewStatus: "APPROVED" }),
    ],
  }));
  assert.match(html, /Entregado, por validar/);
  assert.match(html, /La tienda marcó la entrega como no conforme · No es la casa/);
  assert.match(html, /Conforme/);
  const detail = renderToStaticMarkup(React.createElement(orderDetail.default, {
    order: order({ status: "FAILED", failureReason: "STORE_REJECTED", reviewStatus: "REJECTED", reviewReason: "No es la casa" }),
    showCollectAmount: true, allowVoucher: true, allowCash: true, onCollect: () => {}, onBack: () => {}, onFailed: () => {},
    onEnterCode: () => {}, onRequestRelease: async () => ({ ok: true }), onDeliverReleased: () => {}, reviewMode: true, payTo,
  }));
  assert.match(detail, /Motivo: No es la casa\. El pedido vuelve a tu ruta/);
});

test("entrega validada: referencia aparte y mapa por dirección si el pedido no trae link", () => {
  const html = render(link({ reviewMode: "DOUBLE_CHECK", orders: [order({ mapsUrl: null, reference: "Puerta verde" })] }));
  assert.match(html, /Referencia<\/dt><dd[^>]*>Puerta verde/);
  assert.match(html, /google\.com\/maps\/search\/\?api=1&amp;query=Av\.%20Prueba%20123%20%C2%B7%20Lima/);
  const plain = render(link({ orders: [order({ mapsUrl: null })] }));
  assert.doesNotMatch(plain, /Ver mapa/, "sin revisión no se agrega el mapa por dirección");
});

test("entrega validada: con saldo muestra los medios de pago del negocio sin inventar datos", () => {
  const due = order({ needsCollection: true, uncoveredAmount: 115, amountToCollect: 115 });
  const html = renderToStaticMarkup(React.createElement(orderDetail.default, {
    order: due, showCollectAmount: true, allowVoucher: true, allowCash: true, onCollect: () => {}, onBack: () => {}, onFailed: () => {},
    onEnterCode: () => {}, onRequestRelease: async () => ({ ok: true }), onDeliverReleased: () => {}, reviewMode: true, payTo,
  }));
  for (const text of ["Medios de pago de la tienda", "Yape tienda", "Celular: 999111222", "Banco: BCP", "Cuenta: 191-0000000-0-00",
    "La tienda acepta Mercado Pago", "wa\.me/51987000111", "sube la foto del comprobante"]) {
    assert.match(html, new RegExp(text));
  }
  assert.doesNotMatch(html, /CCI:/, "un dato vacío no se muestra");
  const empty = renderToStaticMarkup(React.createElement(payToBlock.default, {
    payTo: { destinations: [], whatsapp: null, mercadoPago: false }, title: "Deposita a la tienda",
  }));
  assert.match(empty, /La tienda no registró sus medios de pago/);
  assert.doesNotMatch(empty, /wa\.me/);
});

test("entrega validada: efectivo sin comprobante no deja cerrar el día y ofrece subirlo", () => {
  const cashOrder = order({ status: "DELIVERED", reviewStatus: "PENDING", driverPayments: [cashPaid(115)] });
  const data = link({ reviewMode: "DOUBLE_CHECK", payTo, cashDeposit: deposit({ cashExpected: 115, missing: 115 }), orders: [cashOrder] });
  const html = render(data);
  assert.match(html, /Cobraste S\/ 115\.00 · depositaste S\/ 0\.00/);
  assert.match(html, /Falta S\/ 115\.00/);
  assert.match(html, /Subir comprobante del depósito/);
  const sheet = renderToStaticMarkup(React.createElement(closeDaySheet.default, {
    link: data, onClose: () => {}, onSubmit: async () => ({ ok: true }), onDeposit: () => {},
  }));
  assert.match(sheet, /Falta depositar S\/ 115\.00/);
  assert.doesNotMatch(sheet, /close-cash/, "el efectivo ya no se declara a mano");
  assert.match(sheet, /disabled=""[^>]*>[^<]*<svg[^>]*lucide-flag/);
  const done = link({ reviewMode: "DOUBLE_CHECK", cashDeposit: deposit({ cashExpected: 115, deposited: 115, missing: 0,
    deposits: [{ id: "d-1", amount: 115, method: "YAPE", status: "PENDING", createdAt: "2026-12-07T20:00:00Z", reviewReason: null }] }), orders: [cashOrder] });
  const okSheet = renderToStaticMarkup(React.createElement(closeDaySheet.default, { link: done, onClose: () => {}, onSubmit: async () => ({ ok: true }) }));
  assert.doesNotMatch(okSheet, /disabled=""[^>]*>[^<]*<svg[^>]*lucide-flag/);
  assert.match(render(done), /Por validar/);
});

test("entrega validada: link cerrado o vencido aún pide el comprobante; anulado no", () => {
  const closing = { closedBy: "SYSTEM", closedAt: "2026-12-07T23:00:00Z", delivered: 1, failed: 0, pending: 0, cashExpected: 115, cashDeclared: null };
  const expired = render(link({ active: false, status: "EXPIRED", orders: [], closing, reviewMode: "DOUBLE_CHECK", payTo,
    cashDeposit: deposit({ cashExpected: 115, missing: 115 }) }));
  assert.match(expired, /El link venció/);
  assert.match(expired, /Subir comprobante del depósito/);
  const cancelled = render(link({ active: false, status: "CANCELLED", orders: [], closing, reviewMode: "DOUBLE_CHECK",
    cashDeposit: deposit({ cashExpected: 115, missing: 115 }) }));
  assert.doesNotMatch(cancelled, /Subir comprobante/);
});

test("entrega validada: hoja del depósito con medios de pago, monto y foto obligatoria", () => {
  const html = renderToStaticMarkup(React.createElement(depositSheet.default, {
    summary: deposit({ cashExpected: 115, missing: 115 }), payTo, onClose: () => {}, onSubmit: async () => ({ ok: true }), onDone: () => {},
  }));
  for (const text of ["Comprobante del depósito", "Deposita a la tienda", "Yape tienda", "Monto depositado", "value=\"115\"", "deposit-photo"]) {
    assert.match(html, new RegExp(text));
  }
  assert.match(html, /disabled=""[^>]*>Enviar comprobante/, "sin foto ni medio no se envía");
});

test("entrega validada: los datos de la foto viajan con ella (hora del celular y ubicación)", () => {
  const blob = new Blob(["x"], { type: "image/jpeg" });
  assert.deepEqual({ ...photoMeta.photoMetaFields(blob) }, {});
  photoMeta.rememberPhotoMeta(blob, { takenAt: "2026-12-07T19:30:00.000Z", latitude: -12.1, longitude: -77.03, accuracy: 14.6 });
  assert.deepEqual({ ...photoMeta.photoMetaFields(blob) },
    { takenAt: "2026-12-07T19:30:00.000Z", latitude: "-12.1", longitude: "-77.03", accuracy: "15" });
  const noGps = new Blob(["y"]);
  photoMeta.rememberPhotoMeta(noGps, { takenAt: null, latitude: null, longitude: null, accuracy: null });
  assert.deepEqual({ ...photoMeta.photoMetaFields(noGps) }, {});
});

// FEAT-43 T5: la foto sube aparte de la entrega.
const deliveredOrder = (overrides) => order({ orderId: "o-2", orderNumber: "ORD-000006", status: "DELIVERED", ...overrides });

test("foto por subir: avisa en la tarjeta y no deja cerrar el día", () => {
  const html = render(link({ orders: [deliveredOrder({ photoWaiting: true, photo: { state: "PENDING", reason: null } })] }));
  assert.match(html, /La foto se está subiendo\. No cierres el link\./);
  assert.match(html, /Reintentar ahora/);
  assert.match(html, /disabled=""[^>]*>[\s\S]*Finalizar ruta/);
  assert.match(html, /Falta subir la foto de ORD-000006\./);
});

test("foto perdida o rechazada: pide otra con el motivo; con foto o con motivo de la tienda no molesta", () => {
  const rejected = render(link({ orders: [deliveredOrder({ photo: { state: "PENDING", reason: null }, photoError: "La foto pesa demasiado." })] }));
  assert.match(rejected, /La foto no se guardó: La foto pesa demasiado\./);
  assert.match(rejected, /delivered-photo-gallery/);
  for (const state of ["OK", "NONE"]) {
    const fine = render(link({ orders: [deliveredOrder({ photo: { state, reason: null } })] }));
    assert.doesNotMatch(fine, /rep-photo-|Falta subir/);
  }
});

test("foto como texto (servidor anterior): PENDING pide la foto; OK y NONE no", () => {
  assert.match(render(link({ orders: [deliveredOrder({ photo: "PENDING" })] })), /Falta la foto/);
  for (const photo of ["OK", "NONE"])
    assert.doesNotMatch(render(link({ orders: [deliveredOrder({ photo })] })), /Falta la foto/);
});

test("link cerrado con fotos por subir: pide no cerrar la página", () => {
  const closing = { closedBy: "USER", closedAt: "", delivered: 1, failed: 0, pending: 0, cashExpected: null, cashDeclared: null };
  const html = render(link({ active: false, status: "CLOSED", orders: [], closing }), null, { photosPending: 2 });
  assert.match(html, /Faltan subir 2 fotos\. No cierres esta página\./);
});

test("entrega con la foto pendiente: el envío no lleva archivo", async () => {
  let body;
  await actions.postForm(async (_url, init) => { body = init.body; return new Response("{}"); }, "u", "k", { photoPending: "true" }, null);
  assert.equal(body.get("photoPending"), "true");
  assert.equal(body.get("photo"), null);
  assert.equal(actions.photoUrl("http://api", "TOK", "o-1"), "http://api/rep/TOK/orders/o-1/photo");
});

test("cola: la foto guardada aparte no ocupa localStorage", () => {
  const store = memoryStore();
  offline.saveQueue(store, "T", [{ key: "k", photo: "data:image/jpeg;base64,AAAA", photoStored: true }]);
  const [saved] = offline.readQueue(store, "T");
  assert.equal(saved.photo, null);
  assert.equal(saved.photoStored, true);
});

test("fallas de fotos: esperan sin señal, se mandan una vez y nunca lanzan", async () => {
  const store = memoryStore();
  photoFailures.queueFailure(store, "T", { orderId: "o-1", kind: "entrega", step: "subir", httpStatus: 0 }, "k1");
  await photoFailures.sendFailures(async () => { throw new TypeError("Failed to fetch"); }, "http://api", store, "T");
  assert.equal(photoFailures.readFailures(store, "T").length, 1);
  const calls = [];
  await photoFailures.sendFailures(async (url, init) => { calls.push({ url, init }); return new Response("{}"); }, "http://api", store, "T");
  assert.equal(calls[0].url, "http://api/rep/T/photo-failures");
  assert.equal(calls[0].init.headers["Idempotency-Key"], "k1");
  assert.deepEqual(JSON.parse(calls[0].init.body), { orderId: "o-1", kind: "entrega", step: "subir", httpStatus: 0 });
  assert.equal(photoFailures.readFailures(store, "T").length, 0);
});

test("tamaño de la foto en palabras simples", () => {
  assert.equal(photoPicker.photoSize(3.2 * 1024 * 1024), "3.2 MB");
  assert.equal(photoPicker.photoSize(287 * 1024), "287 KB");
});

// FEAT-43 T5: cobro menor autorizado, segundo contacto y rendición.
const shortDetail = (overrides) => renderToStaticMarkup(React.createElement(orderDetail.default, {
  order: order({ needsCollection: true, uncoveredAmount: 20, driverPayments: [{ kind: "CASH", method: "EFECTIVO", amount: 45, status: "PENDING" }], ...overrides }),
  showCollectAmount: true, allowVoucher: true, allowCash: true, onCollect: () => {}, onBack: () => {}, onFailed: () => {},
  onEnterCode: () => {}, onRequestRelease: async () => ({ ok: true }), onRequestShort: async () => ({ ok: true }), onDeliverReleased: () => {},
}));
const confirmButton = (html) => /<button[^>]*>(?:(?!<\/button>).)*Confirmar entrega/.exec(html)[0];

test("cobro menor: pide autorización, espera y al autorizar deja confirmar", () => {
  const ask = shortDetail({});
  assert.match(ask, /Falta S\/ 20\.00\. La tienda debe autorizar la entrega\./);
  assert.match(ask, /Pedir autorización/);
  assert.match(confirmButton(ask), /disabled=""/);
  const waiting = shortDetail({ shortCollection: "REQUESTED" });
  assert.match(waiting, /Esperando la autorización de la tienda/);
  assert.doesNotMatch(waiting, /Pedir autorización/);
  assert.match(confirmButton(waiting), /disabled=""/);
  const approved = shortDetail({ shortCollection: "APPROVED" });
  assert.match(approved, /La tienda autorizó la entrega/);
  assert.doesNotMatch(approved, /Pedir autorización|data-testid="rep-collect"/);
  assert.doesNotMatch(confirmButton(approved), /disabled=""/);
});

test("cobro menor: sin nada cobrado (o solo guardado sin señal) no se ofrece; con montos ocultos no muestra cuánto", () => {
  assert.doesNotMatch(shortDetail({ driverPayments: [] }), /Pedir autorización/);
  assert.doesNotMatch(shortDetail({ driverPayments: [{ kind: "CASH", method: "EFECTIVO", amount: 45, status: "QUEUED" }] }), /Pedir autorización/);
  assert.match(shortDetail({ uncoveredAmount: null }), /Falta cobrar una parte\. La tienda debe autorizar la entrega\./);
  assert.equal(actions.codeActionUrl("http://api", "T", "short-request", "o-1"), "http://api/rep/T/orders/o-1/short-request");
});

test("tarjeta: distrito y segundo contacto; un servidor anterior no los manda", () => {
  const html = render(link({ orders: [order({ district: "Surco", alsoReceives: { name: "Rosa Prueba", dniMasked: "•••••678", phone: "999 000 111" } })] }));
  assert.match(html, /Distrito<\/dt><dd[^>]*>Surco/);
  assert.match(html, /También recibe<\/dt><dd[^>]*>Rosa Prueba, DNI •••••678<a href="tel:999000111"/);
  assert.doesNotMatch(render(link()), /Distrito|También recibe/);
});

test("cierre: solo se rinde el efectivo; Yape y Plin fueron directo a la tienda", () => {
  const paid = (kind, amount, status = "PENDING") => ({ kind, method: kind === "CASH" ? "EFECTIVO" : "YAPE", amount, status });
  const sheet = (driverPayments, cashDeposit) => renderToStaticMarkup(React.createElement(closeDaySheet.default, {
    link: link({ reviewMode: "DOUBLE_CHECK", cashDeposit, orders: [order({ status: "DELIVERED", driverPayments })] }),
    onClose: () => {}, onSubmit: async () => ({ ok: true }),
  }));
  assert.match(sheet([paid("CASH", 100), paid("VOUCHER", 50), paid("VOUCHER", 30, "REJECTED")], deposit({ cashExpected: 100, missing: 100 })),
    /Cobraste S\/ 150\.00\. S\/ 50\.00 fue por Yape\/Plin directo a la tienda\. Rindes S\/ 100\.00\./);
  assert.match(sheet([paid("VOUCHER", 50)], deposit()), /No tienes efectivo por rendir\./);
  assert.doesNotMatch(sheet([], deposit()), /close-rendition/);
});

test("día cerrado: dice cómo quedó el efectivo", () => {
  const closing = { closedBy: "DRIVER", closedAt: "2026-12-24T23:00:00Z", delivered: 1, failed: 0, pending: 0, cashExpected: 100, cashDeclared: 100 };
  const closed = (cashDeposit, status = "CLOSED") => render(link({ active: false, status, orders: [], closing, reviewMode: "DOUBLE_CHECK", cashDeposit }));
  assert.match(closed(deposit()), /No tienes efectivo por rendir\. Tu día está cerrado\./);
  assert.match(closed(deposit({ cashExpected: 100, deposited: 100 })), /Depositaste S\/ 100\.00\. Finanzas lo está validando\./);
  assert.match(closed(deposit({ cashExpected: 100, deposited: 100, approved: 100 })), /Depositaste S\/ 100\.00\. Finanzas ya lo validó\./);
  assert.doesNotMatch(closed(deposit({ cashExpected: 100, missing: 100 })), /rep-rendition/);
  assert.doesNotMatch(closed(deposit(), "CANCELLED"), /rep-rendition/);
});

test("tarjeta: un faltante o cambio dice qué es y de qué pedido viene; una venta no", () => {
  const html = render(link({ orders: [order({ cambio: { tipo: "FALTANTE", origen: "ORD-000001" } })] }));
  assert.match(html, /data-testid="rep-cambio"/);
  assert.match(html, /FALTANTE<\/span>de ORD-000001/);
  assert.doesNotMatch(render(link()), /rep-cambio/);
});

// FEAT-44 T3 (§6): primero recibe y revisa, después cobra y entrega.
const recojo = (overrides = {}) => ({
  cambio: { tipo: "CAMBIO", origen: "ORD-000001", entrega: ["1x Polo M"], recoge: ["1x Polo S"] },
  recojo: { resultado: null, foto: null, devolver: false, ...overrides },
});
const changeDetail = (overrides, props = {}) => renderToStaticMarkup(React.createElement(orderDetail.default, {
  order: order(overrides), showCollectAmount: true, allowVoucher: true, allowCash: true, onCollect: () => {}, onBack: () => {}, onFailed: () => {},
  onEnterCode: () => {}, onRequestRelease: async () => ({ ok: true }), onDeliverReleased: () => {},
  onReview: async () => ({ kind: "sent" }), onMissing: async () => ({ ok: true }), ...props,
}));
const button = (html, text) => new RegExp(`<button[^>]*>(?:(?!</button>).)*${text}`).exec(html)[0];

test("recojo: sin revisar no se cobra ni se entrega, y rechazar también pide foto", () => {
  const html = changeDetail({ ...recojo(), needsCollection: true, uncoveredAmount: 12 });
  assert.match(html, /1\. Recibe primero/);
  assert.match(html, /Entrega 1x Polo M/);
  assert.match(html, /Recoge 1x Polo S/);
  assert.match(html, /Es ese producto y esa talla/);
  assert.match(html, /Está tal como se entregó: sin uso, con etiqueta y empaque/);
  assert.match(html, /Si no pasa la revisión, no lo recibas ni dejes el nuevo\./);
  assert.doesNotMatch(html, /data-testid="rep-collect"/);
  assert.match(html, /Primero revisa lo que te entrega el cliente\./);
  for (const text of ["Confirmar entrega", "No está como se entregó", "Recibí el producto"]) assert.match(button(html, text), /disabled=""/);
  assert.doesNotMatch(button(html, "El cliente no lo tiene"), /disabled=""/);
});

test("recojo: aprobado abre el cobro y la entrega; rechazado no", () => {
  const collect = changeDetail({ ...recojo({ resultado: "bien", foto: "OK" }), needsCollection: true, uncoveredAmount: 12 });
  assert.match(collect, /Producto recibido/);
  assert.match(collect, /Cobrar S\/ 12\.00/);
  assert.doesNotMatch(button(changeDetail(recojo({ resultado: "bien", foto: "OK" })), "Confirmar entrega"), /disabled=""/);
  const bad = changeDetail({ ...recojo({ resultado: "mal", foto: "OK" }), status: "FAILED", failureReason: "OTRO" });
  assert.match(bad, /No está como se entregó/);
  assert.match(bad, /Volver a revisar/);
  assert.match(button(bad, "Confirmar entrega"), /disabled=""/);
  // La revisión aprobada sin señal todavía no llegó: el servidor no aceptaría la entrega.
  const queued = changeDetail(recojo({ resultado: "bien", porEnviar: true }));
  assert.match(button(queued, "Confirmar entrega"), /disabled=""/);
  assert.match(queued, /Espera a que se envíe la revisión\./);
  // Solo recojo: no hay nada nuevo que dejar.
  assert.doesNotMatch(changeDetail({ ...recojo(), cambio: { tipo: "RECOJO", origen: "ORD-1", entrega: [], recoge: ["1x Polo S"] } }), /ni dejes el nuevo/);
  assert.doesNotMatch(changeDetail({}), /rep-recojo|rep-faltante|Falta un producto/);
});

test("recojo: «Devolver a almacén» y su foto pendiente no dejan cerrar el día", () => {
  const closeButton = (html) => button(html, "Finalizar ruta y cerrar el día");
  const back = render(link({ orders: [order({ ...recojo({ resultado: "bien", foto: "OK", devolver: true }), status: "DELIVERED" })] }));
  assert.match(back, /Devolver a almacén/);
  assert.match(back, /Devuelve a almacén lo que recogiste en ORD-000005\./);
  assert.match(closeButton(back), /disabled=""/);
  const photo = render(link({ orders: [order({ ...recojo({ resultado: "bien", foto: "PENDING" }), status: "DELIVERED" })] }));
  assert.match(photo, /Falta la foto del producto que recibiste\./);
  assert.match(closeButton(photo), /disabled=""/);
  const received = render(link({ orders: [order({ ...recojo({ resultado: "bien", foto: "OK" }), status: "DELIVERED" })] }));
  assert.doesNotMatch(received, /Devolver a almacén/);
  assert.doesNotMatch(closeButton(received), /disabled=""/);
});

test("recojo sin señal: la revisión se ve al instante y viaja sin la foto si el celular la guardó", async () => {
  const review = (resultado, extra = {}) => ({ type: "REVISION", key: "k", orderId: "o-1", orderNumber: "ORD-000005", resultado, photoPending: true, photo: null, createdAt: "", ...extra });
  const [ok] = offline.applyQueue([order({ ...recojo(), status: "FAILED", failureReason: "OTRO" })], [review("bien")]);
  assert.deepEqual([ok.status, ok.recojo.resultado, ok.recojo.porEnviar, ok.failureReason], ["ASSIGNED", "bien", true, null]);
  const [bad] = offline.applyQueue([order(recojo())], [review("bien"), review("no_tiene")]);
  assert.deepEqual([bad.status, bad.recojo.resultado, bad.failureNote], ["FAILED", "no_tiene", "El cliente no tiene el producto que debía entregar"]);
  assert.equal(offline.applyQueue([order({ status: "DELIVERED", ...recojo() })], [review("mal")])[0].status, "DELIVERED");
  assert.equal(actions.actionUrl("http://api", "T", review("mal")), "http://api/rep/T/orders/o-1/revision");
  const pending = actions.actionBody(review("mal"));
  assert.deepEqual([pending.get("resultado"), pending.get("photoPending"), pending.get("photo")], ["mal", "true", null]);
  const joined = actions.actionBody(review("mal", { photo: "data:image/jpeg;base64,AAAA", photoPending: false, meta: { photoTakenAt: "x" } }));
  assert.equal(joined.get("photoPending"), null);
  assert.ok(joined.get("photo"));
  assert.equal(joined.get("photoTakenAt"), "x");
  assert.equal(actions.reviewPhotoUrl("http://api", "T", "o-1"), "http://api/rep/T/orders/o-1/revision/photo");
});

test("falta un producto: el adelanto cubre primero lo que recibe (total 89, adelanto 20, falta 50 → cobra 19)", () => {
  const productos = [{ itemId: "a", nombre: "Polo", cantidad: 1, valor: 39 }, { itemId: "b", nombre: "Jean", cantidad: 1, valor: 50 }];
  const base = order({ uncoveredAmount: 69, productos });
  assert.equal(faltanteBlock.collectWithout(base, { b: 1 }), 19);
  // Ya había avisado uno: se parte de lo que se cobraba antes.
  const again = order({ uncoveredAmount: 19, productos, faltante: { faltan: [{ itemId: "b", nombre: "Jean", cantidad: 1 }], descontado: 50 } });
  assert.equal(faltanteBlock.collectWithout(again, { a: 1 }), 30);
  assert.equal(faltanteBlock.collectWithout(order({ uncoveredAmount: 0, productos }), { b: 1 }), 0);
  assert.equal(faltanteBlock.collectWithout(order({ uncoveredAmount: 60, productos: [{ itemId: "a", nombre: "Media", cantidad: 3, valor: 60 }] }), { a: 1 }), 40);
  assert.equal(faltanteBlock.collectWithout(order({ uncoveredAmount: null, productos }), { b: 1 }), null);
  assert.match(changeDetail({ productos }), /Falta un producto/);
  const reported = changeDetail({ productos, faltante: again.faltante });
  assert.match(reported, /Falta: 1x Jean/);
  assert.match(reported, /El cobro bajó S\/ 50\.00\./);
  assert.match(reported, /No faltaba nada/);
  assert.equal(actions.missingUrl("http://api", "T", "o-1"), "http://api/rep/T/orders/o-1/faltante");
});

test("cola: lo nuevo de un pedido va detrás de lo que ya espera, y si lo rechazan se ve el motivo", async () => {
  const sent = [];
  let respond = () => ({ kind: "retry", status: 0 });
  const refs = [];
  const fakeReact = {
    useMemo: (fn) => fn(), useCallback: (fn) => fn, useEffect: () => {}, useState: (value) => [value, () => {}],
    useRef: (current) => { const ref = { current }; refs.push(ref); return ref; },
  };
  const hook = load("../src/components/repartidor/useRepPortal.ts", {
    react: fakeReact,
    "./actions": { ...actions, sendAction: async (_f, _a, _t, action) => { sent.push(action.resultado); return respond(action); } },
    "./photoFailures": photoFailures, "./photoMeta": photoMeta, "./offline": offline,
    "./photoStore": { devicePhotoStore: { put: async () => {}, list: async () => [], remove: async () => {} } },
  }, { navigator: { onLine: true }, fetch: async () => ({ ok: true, status: 200, json: async () => ({ active: true, orders: [] }) }), crypto, Date, Set, Promise, URL, Blob, FormData });
  const portal = hook.useRepPortal("T", "http://api");
  const order5 = { orderId: "o-1", orderNumber: "ORD-000005" };
  const queue = () => [...(refs.find((ref) => Array.isArray(ref.current) && ref.current.some((item) => item?.type === "REVISION"))?.current ?? [])];
  assert.equal((await portal.review(order5, "no_tiene", null)).kind, "queued");
  assert.equal((await portal.review(order5, "mal", null)).kind, "queued");
  assert.deepEqual([sent, queue().map((item) => item.resultado)], [["no_tiene", "no_tiene"], ["no_tiene", "mal"]]); // la nueva no se adelanta
  sent.length = 0;
  respond = (action) => (action.resultado === "bien" ? { kind: "rejected", status: 409, message: "Ya se entregó." } : { kind: "sent" });
  assert.deepEqual({ ...(await portal.review(order5, "bien", null)) }, { kind: "rejected", message: "Ya se entregó." });
  assert.deepEqual([sent, queue()], [["no_tiene", "mal", "bien"], []]);
});

test("foto de entrega opcional (la tienda no la pide): título «opcional» y sin «No puedo tomar la foto»", () => {
  const code = renderToStaticMarkup(React.createElement(codeSheet.default, {
    order: order(), onClose: () => {}, onSubmit: async () => ({ ok: true }), onDelivered: () => {}, requirePhoto: false,
  }));
  assert.match(code, /Foto de la entrega \(opcional\)/);
  assert.doesNotMatch(code, /obligatoria/);
  assert.doesNotMatch(code, /No puedo tomar la foto/);
  assert.match(code, /La foto de la entrega es opcional/);
  assert.match(code, /Tomar foto/); // la puede tomar igual
  const released = renderToStaticMarkup(React.createElement(releasedSheet.default, {
    order: order(), onClose: () => {}, onSubmit: async () => ({ ok: true }), onDelivered: () => {}, noCodeRequired: true, requirePhoto: false,
  }));
  assert.match(released, /Foto de la entrega \(opcional\)/);
  assert.doesNotMatch(released, /No puedo tomar la foto/);
});

test("foto de entrega: sin la clave del portal nuevo (servidor viejo) o con true se sigue pidiendo", () => {
  for (const requirePhoto of [undefined, true]) {
    const html = renderToStaticMarkup(React.createElement(releasedSheet.default, {
      order: order(), onClose: () => {}, onSubmit: async () => ({ ok: true }), onDelivered: () => {}, requirePhoto,
    }));
    assert.match(html, /Foto de la entrega \(obligatoria\)/);
    assert.match(html, /No puedo tomar la foto/);
  }
});

test("entrega sin foto (skipPhoto): se confirma sin foto ni motivo y no queda nada por subir", async () => {
  const bodies = [];
  const refs = [];
  const fakeReact = {
    useMemo: (fn) => fn(), useCallback: (fn) => fn, useEffect: () => {}, useState: (value) => [value, () => {}],
    useRef: (current) => { const ref = { current }; refs.push(ref); return ref; },
  };
  const hook = load("../src/components/repartidor/useRepPortal.ts", {
    react: fakeReact,
    "./actions": actions,
    "./photoFailures": photoFailures, "./photoMeta": photoMeta, "./offline": offline,
    "./photoStore": { devicePhotoStore: { put: async () => {}, list: async () => [], remove: async () => {} } },
  }, {
    navigator: { onLine: true },
    fetch: async (url, init) => {
      if (init?.method === "POST") {
        bodies.push({ url, fields: Object.fromEntries(init.body.entries()) });
        return new Response(JSON.stringify({ delivered: true }), { status: 200 });
      }
      return { ok: true, status: 200, json: async () => ({ active: true, orders: [] }) };
    },
    crypto, Date, Set, Promise, URL, Blob, FormData, Response,
  });
  const portal = hook.useRepPortal("T", "http://api");
  const ref = { orderId: "o-1", orderNumber: "ORD-000005" };
  const done = await portal.deliverNoCode(ref, { skipPhoto: true });
  assert.equal(done.ok, true);
  assert.equal(bodies.length, 1);
  assert.match(bodies[0].url, /\/orders\/o-1\/deliver-no-code$/);
  for (const field of ["photo", "photoPending", "noPhotoReason"]) assert.equal(field in bodies[0].fields, false, field);
  const withCode = await portal.validateCode(ref, "1234", { skipPhoto: true });
  assert.equal(withCode.ok, true);
  assert.equal(bodies[1].fields.codigo, "1234");
  assert.equal("noPhotoReason" in bodies[1].fields, false);
});
