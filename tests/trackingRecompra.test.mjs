import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = readFileSync(new URL("../src/components/rastreo/RecompraFlow.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  fileName: "RecompraFlow.tsx",
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

// Primer useState = paso, segundo = productos, tercero = cargando.
function render(products, loading) {
  const forced = [1, products, loading];
  let call = 0;
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => name === "react"
      ? { ...React, useState: (initial) => [call < forced.length ? forced[call++] : initial, () => {}], useEffect: () => {} }
      : require(name),
    process: { env: {} },
  });
  return renderToStaticMarkup(React.createElement(exports.default, { orderNumber: "TEST", defaultAddress: "x" }));
}

test("without offers (empty, failed or loading catalog) the section is not rendered", () => {
  assert.equal(render([], false), "");
  assert.equal(render([], true), "");
});

test("with offers the section is rendered", () => {
  const html = render([{ id: "1", name: "Oferta de prueba", price: 10 }], false);
  assert.match(html, /Volver a comprar/);
  assert.match(html, /Oferta de prueba/);
});
