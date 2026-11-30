/**
 * D04 — seguimiento del lead en la ficha de Marketing > Leads (M05).
 *
 * Corre SOLO contra el tenant QA, con `QA_USER` / `QA_PASSWORD` (sesion de cliente, nunca usuarios reales de Mapaal).
 * Escribe una nota en el seguimiento de UN lead del tenant QA (solo insercion; no envia correos ni publica nada).
 *
 * Guion: 1) /marketing/leads lista leads; 2) la ficha muestra "Seguimiento" con estado vigente e historial;
 * 3) se guarda una nota y el historial crece en una fila, con el POST autenticado a .../seguimiento.
 *
 * RESULT_D04=PASS se imprime al final, despues de las aserciones.
 * Ejecutar: BASE_URL=... QA_USER=... QA_PASSWORD=... npx playwright test e2e/mapaal/D04.spec.ts
 */
import { expect, test } from "@playwright/test";

import { iniciarSesionQA } from "./sesion-qa";

const BASE_URL = (process.env.BASE_URL ?? process.env.PLAYWRIGHT_BASE_URL ?? "").replace(/\/+$/, "");
const QA_USER = process.env.QA_USER ?? "";
const QA_PASSWORD = process.env.QA_PASSWORD ?? "";

test.skip(!BASE_URL || !QA_USER || !QA_PASSWORD, "Faltan BASE_URL, QA_USER o QA_PASSWORD");

test("D04: ficha del lead -> seguimiento -> guardar nota agrega una fila al historial", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await iniciarSesionQA(browser, { baseUrl: BASE_URL, usuario: QA_USER, clave: QA_PASSWORD });

  await page.goto(`${BASE_URL}/marketing/leads`);
  const lead = page.getByTestId("lead-web").first();
  await expect(lead, "el tenant QA debe tener al menos un lead del sitio").toBeVisible({ timeout: 30_000 });
  await lead.click();

  const seg = page.getByTestId("seguimiento");
  await expect(seg).toBeVisible({ timeout: 30_000 });
  await expect(seg.getByTestId("seguimiento-estado")).toBeVisible({ timeout: 30_000 });
  const antes = await seg.getByTestId("seguimiento-fila").count();

  const nota = `Nota QA D04 ${Date.now()}`;
  await seg.getByLabel("Nota").fill(nota);
  const post = page.waitForResponse((r) => /\/crm\/leads\/[^/]+\/seguimiento$/.test(r.url()) && r.request().method() === "POST");
  await seg.getByRole("button", { name: "Guardar seguimiento" }).click();
  const resp = await post;
  expect(resp.status()).toBe(200);
  expect(resp.request().headers()["authorization"] ?? "").toMatch(/^Bearer /);

  await expect(seg.getByTestId("seguimiento-fila")).toHaveCount(antes + 1);
  await expect(seg.getByText(nota)).toBeVisible();

  console.log("RESULT_D04=PASS");
});
