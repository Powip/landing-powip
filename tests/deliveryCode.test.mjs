import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

// Compile the pure helper in memory, so the tests do not require Node's
// experimental TypeScript loader or a new test framework/dependency.
const source = readFileSync(new URL("../src/components/rastreo/deliveryCode.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  fileName: "deliveryCode.ts",
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { getPrivateDeliveryCode, getVisibleDeliveryCode, shouldHintPrivateCode, shouldStopTrackingPolling } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const deliverySecret = "TEST-DELIVERY-CODE";
const shippingSecret = "TEST-SHIPPING-KEY";

function tracking(overrides = {}) {
  return {
    status: "EN_ENVIO",
    totals: { grandTotal: 65, totalPaid: 25, pendingAmount: 40 },
    shippingInfo: { shippingKey: shippingSecret },
    ...overrides,
  };
}

for (const status of ["PENDIENTE", "PREPARADO", "EN_ENVIO", "ENTREGADO"]) {
  test(`65 total, 25 paid, 40 owed never releases shipping key in ${status}`, () => {
    assert.equal(getVisibleDeliveryCode(tracking({ status })), null);
  });

  test(`unpaid deliveryCode never bypasses the balance gate in ${status}`, () => {
    assert.equal(getVisibleDeliveryCode(tracking({
      status,
      deliveryCode: { code: deliverySecret, status: "activo" },
    })), null);
  });

  test(`valid fully paid balance releases shipping key in ${status}`, () => {
    assert.equal(getVisibleDeliveryCode(tracking({
      status,
      totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    })), shippingSecret);
  });
}

test("the agency shipping key never mixes with the Powip delivery code", () => {
  assert.equal(getVisibleDeliveryCode(tracking({
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    deliveryCode: { code: "0427", status: "activo" },
  })), shippingSecret);
  assert.equal(getVisibleDeliveryCode(tracking({
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    shippingInfo: null,
    deliveryCode: { code: "0427", status: "activo" },
  })), null);
});

// Módulo Repartidor, parte 3: el servidor solo manda deliveryCode con la llave privada k del cliente.
test("private delivery code shows even with balance and tells the COD amount", () => {
  assert.deepEqual(getPrivateDeliveryCode(tracking({ deliveryCode: { code: "0427", status: "activo" } })), {
    code: "0427", used: false, payOnDelivery: 40,
  });
});

test("private delivery code of a paid order asks for nothing to pay", () => {
  assert.deepEqual(getPrivateDeliveryCode(tracking({
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    deliveryCode: { code: "0427", status: "validado" },
  })), { code: "0427", used: true, payOnDelivery: null });
});

for (const pendingAmount of [undefined, null, "40", NaN, Infinity, -5]) {
  test(`private code with unreliable balance ${String(pendingAmount)} does not invent an amount`, () => {
    assert.equal(getPrivateDeliveryCode(tracking({
      totals: { grandTotal: 65, totalPaid: 25, pendingAmount },
      deliveryCode: { code: "0427", status: "activo" },
    }))?.payOnDelivery, null);
  });
}

test("a cancelled order never shows the private delivery code", () => {
  assert.equal(getPrivateDeliveryCode(tracking({ status: "ANULADO", deliveryCode: { code: "0427", status: "activo" } })), null);
});

for (const code of ["", "   ", "12345", "12a4", deliverySecret, 427]) {
  test(`malformed private code ${JSON.stringify(code)} is not shown`, () => {
    assert.equal(getPrivateDeliveryCode(tracking({ deliveryCode: { code, status: "activo" } })), null);
  });
}

test("without k the page only hints where the code is", () => {
  assert.equal(shouldHintPrivateCode(tracking({ hasDeliveryCode: true })), true);
  assert.equal(shouldHintPrivateCode(tracking({ hasDeliveryCode: true, deliveryCode: { code: "0427", status: "activo" } })), false);
  assert.equal(shouldHintPrivateCode(tracking({ hasDeliveryCode: false })), false);
  assert.equal(shouldHintPrivateCode(tracking({})), false);
  assert.equal(shouldHintPrivateCode(tracking({ status: "ANULADO", hasDeliveryCode: true })), false);
});

test("a cancelled order never releases either code even with zero balance", () => {
  assert.equal(getVisibleDeliveryCode(tracking({
    status: "ANULADO",
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    deliveryCode: { code: deliverySecret, status: "activo" },
  })), null);
});

for (const pendingAmount of [undefined, null, "0", "", false, NaN, Infinity, -Infinity, -5]) {
  test(`invalid pending balance ${String(pendingAmount)} fails closed for both code sources`, () => {
    assert.equal(getVisibleDeliveryCode(tracking({
      totals: { grandTotal: 65, totalPaid: 65, pendingAmount },
      deliveryCode: { code: deliverySecret, status: "activo" },
    })), null);
  });
}

test("missing totals fails closed", () => {
  assert.equal(getVisibleDeliveryCode(tracking({ totals: undefined })), null);
});

test("null totals fails closed", () => {
  assert.equal(getVisibleDeliveryCode(tracking({ totals: null })), null);
});

test("delivered with pending debt keeps polling for payment confirmation", () => {
  assert.equal(shouldStopTrackingPolling(tracking({ status: "ENTREGADO" })), false);
});

test("delivered with missing balance keeps polling", () => {
  assert.equal(shouldStopTrackingPolling(tracking({ status: "ENTREGADO", totals: undefined })), false);
});

test("fully paid delivered order is terminal", () => {
  assert.equal(shouldStopTrackingPolling(tracking({
    status: "ENTREGADO", totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
  })), true);
});

test("cancelled order is terminal even without payment facts", () => {
  assert.equal(shouldStopTrackingPolling(tracking({ status: "ANULADO", totals: undefined })), true);
});

test("absence of both code sources does not invent a code", () => {
  assert.equal(getVisibleDeliveryCode(tracking({
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    shippingInfo: null,
    deliveryCode: null,
  })), null);
});

test("empty alternative code falls back to the paid shipping key", () => {
  assert.equal(getVisibleDeliveryCode(tracking({
    totals: { grandTotal: 65, totalPaid: 65, pendingAmount: 0 },
    deliveryCode: { code: "   ", status: "activo" },
  })), shippingSecret);
});

test("the rendered page consumes the gated value, never a raw code", () => {
  const page = readFileSync(new URL("../src/app/rastreo/[orderNumber]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /const deliveryCode = getVisibleDeliveryCode\(data\);/);
  assert.match(page, /deliveryCode && \(/);
  assert.match(page, /\{deliveryCode\}/);
  assert.match(page, /cache: "no-store"/);
  assert.match(page, /discardDataOnError: true/);
  assert.match(page, /shouldStopPolling: shouldStopTrackingPolling/);
  assert.doesNotMatch(page, /\{data\.(?:deliveryCode\?*\.code|shippingInfo\?*\.shippingKey)\}/);
  assert.match(page, /const privateCode = getPrivateDeliveryCode\(data\);/);
  assert.match(page, /\{privateCode\.code\}/);
  assert.match(page, /encodeURIComponent\(accessKey\)/);
});
