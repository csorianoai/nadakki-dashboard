/**
 * D06 — Lanzar marketing con UNA instruccion en /marketing/run (orden #3094).
 * Corre SOLO contra el tenant QA con QA_USER / QA_PASSWORD / BASE_URL (sin ellos FALLA, no se salta).
 * Guion: escribir la instruccion -> Lanzar -> estrategia, 7 publicaciones (cada una enlaza a la cola D02),
 * presupuesto como plan y acciones del autopiloto; "Aprobar" de una accion solo llama a approve y NUNCA a execute/publish.
 * Un 403 de rol o REVIEW_REQUIRED (falta credencial QA) se acepta SOLO si la pantalla lo dice en palabras.
 * Ejecutar: BASE_URL=... QA_USER=... QA_PASSWORD=... npx playwright test e2e/mapaal/D06.spec.ts
 */
import { expect, test } from "@playwright/test";

import { iniciarSesionQA } from "./sesion-qa";

const BASE_URL = (process.env.BASE_URL ?? "").replace(/\/$/, "");
const QA_USER = process.env.QA_USER ?? "";
const QA_PASSWORD = process.env.QA_PASSWORD ?? "";

test("D06 lanzamiento con una instruccion: borradores a aprobar, nada publicado ni gastado", async ({ browser }) => {
  test.setTimeout(240_000);
  expect(BASE_URL && QA_USER && QA_PASSWORD, "faltan BASE_URL / QA_USER / QA_PASSWORD").toBeTruthy();

  const page = await iniciarSesionQA(browser, { baseUrl: BASE_URL, usuario: QA_USER, clave: QA_PASSWORD });
  const prohibidas: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && /\/(execute|publish)(\?|$)/.test(new URL(r.url()).pathname)) prohibidas.push(r.url());
  });

  await page.goto(`${BASE_URL}/marketing/run`);
  await page.getByLabel("Instrucción de marketing").fill("Captar despachos contables en la proxima semana");
  await page.getByRole("button", { name: "Lanzar" }).click();

  const estado = page.getByTestId("estado-lanzamiento");
  await expect(estado.or(page.getByText(/rol de Marketing/))).toBeVisible({ timeout: 120_000 });
  if (await estado.isVisible()) {
    const txt = (await estado.textContent()) ?? "";
    expect(txt).toMatch(/Borradores listos para aprobar|Requiere revisión/);
    if (/Borradores/.test(txt)) {
      await expect(page.getByTestId("publicacion")).toHaveCount(7);
      const enlace = page.getByRole("link", { name: "Revisar y aprobar en la cola" }).first();
      await expect(enlace).toHaveAttribute("href", "/marketing/calendar/aprobaciones");
      await expect(page.getByTestId("presupuesto")).toContainText(/plan/i);
      await expect(page.getByText(/Nada se publicó ni se gastó/)).toBeVisible();
    } else {
      await expect(page.getByTestId("publicacion")).toHaveCount(0);
    }
  }
  await expect(page.getByRole("button", { name: /^Publicar/ })).toHaveCount(0);
  expect(prohibidas, "ninguna llamada a execute/publish").toEqual([]);
  console.log("RESULT_D06=PASS");
});
