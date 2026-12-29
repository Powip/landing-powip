import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const compiled = ts.transpileModule(readFileSync(new URL("../src/components/rastreo/CambioCliente.tsx", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText;
const m = {};
vm.runInNewContext(compiled, { exports: m, require });

const nada = () => {};
const caso = (mas = {}) => ({
  id: "c1", titulo: "Tu cambio", mensaje: null, llevamos: ["1 × Polo L"], entregas: ["1 × Polo M"], porAgencia: false, envio: { paga: "negocio", monto: null }, pago: null, aFavor: null,
  faltaAceptar: false, enviarA: null, guia: null, pasos: [{ texto: "Solicitud recibida", hecho: true }, { texto: "Entregado", hecho: false }], ...mas,
});
const ver = (mas) => renderToStaticMarkup(React.createElement(m.CasoVista, { caso: caso(mas), ocupado: false, onAceptar: nada, onGuia: nada, onFoto: nada }));

test("muestra qué recibe, qué entrega, quién paga y el avance", () => {
  const html = ver();
  for (const t of ["Tu cambio", "Te llevamos", "Ten listo para entregar", "Lo pagamos nosotros", "Solicitud recibida", "Entregado"]) assert.ok(html.includes(t), t);
  assert.ok(!html.includes("Acepto y continuamos"));
  assert.ok(ver({ envio: { paga: "cliente", monto: 12 }, pago: { monto: 32, hecho: false } }).includes("S/ 12.00, a tu cargo"));
  assert.ok(ver({ envio: { paga: "cliente", monto: null } }).includes("A tu cargo, al courier"));
  assert.ok(ver({ aFavor: { como: "saldo", monto: 20 } }).includes("Saldo para tu próxima compra"));
});

test("pide aceptar, y por Shalom da los datos y el formulario", () => {
  assert.ok(ver({ faltaAceptar: true }).includes("Acepto y continuamos"));
  const guia = { editable: true, pideClave: false, numero: null, codigo: null, conClave: false, conFoto: false, oficina: null, noEncontrada: false };
  const enviarA = { agencia: "CERES", nombre: "Tienda", documento: "20123456789", telefono: "999888777", flete: "negocio" };
  const html = ver({ porAgencia: true, enviarA, guia });
  for (const t of ["Nos envías", "RUC", "Por pagar en destino", "Nro tracking (número de guía)", "Adjuntar foto de la guía"]) assert.ok(html.includes(t), t);
  assert.ok(ver({ guia: { ...guia, noEncontrada: true, conFoto: true } }).includes("Shalom no encuentra esa guía"));
  const despues = ver({ guia: { ...guia, editable: false, numero: "96120001" } });
  assert.ok(despues.includes("Registraste la guía 96120001.") && !despues.includes("<form"));
  const clave = ver({ guia: { ...guia, editable: false, pideClave: true, numero: "96120001" } });
  assert.ok(clave.includes("Nos falta la clave") && !clave.includes("Nro tracking") && !clave.includes("Adjuntar foto"));
});

test("el reporte dice qué falta; con un solo producto ya viene elegido", () => {
  const form = (productos) => renderToStaticMarkup(React.createElement(m.ReporteForm, { productos, ocupado: false, onEnviar: nada }));
  const dos = form([{ id: "a", nombre: "Polo" }, { id: "b", nombre: "Gorra" }]);
  assert.ok(dos.includes("1. ¿Con cuál producto?") && dos.includes("Elige el producto.") && /<button type="submit" disabled/.test(dos));
  const uno = form([{ id: "a", nombre: "Polo" }]);
  assert.ok(uno.includes("¿Qué pasó con tu pedido?") && uno.includes("Elige qué pasó.") && !uno.includes("¿Con cuál"));
  assert.equal(m.faltaReporte("a", "falto"), "");
});

test("la guía se guarda por partes y se revisa antes de enviar", () => {
  assert.deepEqual({ ...m.datosGuia(" 9612 0001 ", "", "") }, { guia: "96120001" });
  assert.deepEqual({ ...m.datosGuia("", "k7rt", "4321") }, { codigo: "K7RT", clave: "4321" });
  assert.match(m.datosGuia("12", "", ""), /6 como mínimo/);
  assert.match(m.datosGuia("", "K", ""), /4 a 8/);
  assert.match(m.datosGuia("", "", "12"), /4 dígitos/);
});
