/**
 * D05 · Analitica de Marketing con contrato medido. SOLO en el tenant QA (QA_USER / QA_PASSWORD, BASE_URL).
 * Comprueba: dashboard M07B y budget M06 responden 200 con sesion, la pantalla rotula el origen, y registrar
 * gasto manual de Meta (marcado QA) devuelve 2xx con origen manual. No gasta ni publica nada.
 */
import { expect, test } from "@playwright/test";

import { iniciarSesionQA } from "../mapaal/sesion-qa";

const BASE_URL = (process.env.BASE_URL ?? process.env.PLAYWRIGHT_BASE_URL ?? "").replace(/\/+$/, "");
const QA_USER = process.env.QA_USER ?? "";
const QA_PASSWORD = process.env.QA_PASSWORD ?? "";

test.skip(!BASE_URL || !QA_USER || !QA_PASSWORD, "Faltan BASE_URL, QA_USER o QA_PASSWORD");

test("D05: Analitica muestra origen por cifra, tope y registra gasto manual", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await iniciarSesionQA(browser, { baseUrl: BASE_URL, usuario: QA_USER, clave: QA_PASSWORD });
  const malas: string[] = [];
  page.on("response", (r) => {
    if (r.url().includes("/api/v1/marketing/") && r.status() >= 400 && r.request().method() === "GET") malas.push(`${r.status()} ${r.url()}`);
  });

  await page.goto(`${BASE_URL}/marketing/analytics`);
  await expect(page.getByTestId("medido-leads")).toBeVisible({ timeout: 45_000 });
  await expect(page.getByTestId("medido-cpl")).toBeVisible();
  await expect(page.getByTestId("medido-tope")).toBeVisible();
  await expect(page.getByText(/DEMO/)).toHaveCount(0);

  const dia = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Fecha").fill(dia);
  await page.getByLabel("Campaña").fill("qa-d05");
  await page.getByLabel("Gasto").fill("1.5");
  await page.getByLabel("Moneda").fill("USD");
  await page.getByLabel("Leads").fill("1");
  const respuesta = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/api/v1/marketing/analytics/manual"));
  await page.getByRole("button", { name: /Registrar gasto manual/ }).click();
  const res = await respuesta;
  expect(res.status(), `POST manual -> ${res.status()}`).toBeLessThan(300);
  expect((await res.json()).origin).toBe("manual");
  await expect(page.getByText(/Registrado como manual/)).toBeVisible();
  await expect(page.getByTestId("medido-gasto").getByText("Manual")).toBeVisible({ timeout: 30_000 });
  expect(malas, malas.join("\n")).toEqual([]);
  console.log("RESULT_D05=PASS");
});
