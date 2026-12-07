import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

async function load(path) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
}

const brand = await load("../src/components/rastreo/brand.ts");
const host = await load("../src/lib/trackingHost.ts");

test("sin marca o con datos raros: rastreo de Powip", () => {
  assert.equal(brand.readTrackingBrand(null), null);
  assert.equal(brand.readTrackingBrand("x"), null);
  assert.deepEqual(brand.readTrackingBrand({ theme: "neon", color: "red", logoUrl: "javascript:alert(1)" }), {
    theme: "dark",
    color: null,
    displayName: null,
    logoUrl: null,
  });
});

test("escala del color: 500 es el color de la empresa y el texto del botón se lee", () => {
  const scale = brand.accentScale("#0e7c66");
  assert.equal(scale[500], "#0e7c66");
  assert.equal(brand.onAccent("#0e7c66"), "#ffffff");
  assert.equal(brand.onAccent("#facc15"), "#111827");
  assert.ok(brand.contrastRatio(brand.onAccent("#facc15"), "#facc15") >= 4.5);
});

test("fondo claro: el texto de acento contrasta con el fondo", () => {
  for (const color of ["#facc15", "#22d3ee", "#4c2fb5", "#e11d48"]) {
    const vars = brand.brandCssVars({ theme: "light", color, displayName: null, logoUrl: null });
    assert.ok(brand.contrastRatio(vars["--color-purple-300"], "#ffffff") >= 4.5, color);
    assert.ok(brand.contrastRatio(vars["--color-purple-400"], "#ffffff") >= 3, color);
    assert.match(vars.background, /linear-gradient/);
  }
  const dark = brand.brandCssVars({ theme: "dark", color: "#0e7c66", displayName: null, logoUrl: null });
  assert.equal(dark.background, undefined);
  assert.equal(dark["--color-purple-500"], "#0e7c66");
  const navy = brand.brandCssVars({ theme: "dark", color: "#000033", displayName: null, logoUrl: null });
  assert.ok(brand.contrastRatio(navy["--color-purple-300"], "#0f172a") >= 4.5);
});

test("iniciales", () => {
  assert.equal(brand.brandInitials("Tienda Verde"), "TV");
  assert.equal(brand.brandInitials("aurora"), "AU");
  assert.equal(brand.brandInitials(""), "");
});

test("hosts: powip y locales son principales; el dominio de una empresa no", () => {
  assert.equal(host.isMainLandingHost("powip.lat", ""), true);
  assert.equal(host.isMainLandingHost("localhost:3071", ""), true);
  assert.equal(host.isMainLandingHost("landing-powip-abc.vercel.app", ""), true);
  assert.equal(host.isMainLandingHost("rastreo.tiendaa.com", ""), false);
  assert.equal(host.isMainLandingHost("rastreo.tiendaa.com.localhost:3071", ""), false);
  assert.equal(host.isMainLandingHost("www.powip.lat", "powip.lat"), false);
});

test("en un dominio propio solo se sirve el rastreo", () => {
  assert.equal(host.isAllowedOnTrackingHost("/rastreo/ORD-1"), true);
  assert.equal(host.isAllowedOnTrackingHost("/_next/static/x.js"), true);
  for (const path of ["/", "/crear-cuenta", "/rep/abc", "/api/mock", "/partners"]) {
    assert.equal(host.isAllowedOnTrackingHost(path), false, path);
  }
});
