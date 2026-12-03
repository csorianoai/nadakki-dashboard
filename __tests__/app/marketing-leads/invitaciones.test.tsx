/** @jest-environment jsdom */
/** INV-5 · Panel de invitaciones: crear (borrador, códigos una vez), aprobar, marcar enviada, revocar con motivo. */
import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import Page from "@/app/marketing/leads/invitaciones/page";

let mockTenantId = "406def84-c76d-5b87-8e40-f7d412929c40";
jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: mockTenantId }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);

let llamadas: Array<{ url: string; method: string; body?: unknown }> = [];
let filas: unknown[] = [];
const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as Response;
const fila = (id: string, status: string) => ({ id, core: "legal", campaign: "lanz-legal-rd", recipient_email: `${id}@bufete.test`,
  recipient_name: null, code_hint: "Q7XK", duration_days: 30, status, expires_at: "2026-12-30T00:00:00Z", redeemed_at: null,
  revoke_reason: null, reminders_sent: 0 });

beforeEach(() => {
  mockTenantId = "406def84-c76d-5b87-8e40-f7d412929c40";
  llamadas = [];
  filas = [fila("a", "draft")];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, body: init?.body ? JSON.parse(init.body as string) : undefined });
    if (url.endsWith("/invitaciones-resumen")) return ok({ por_estado: { sent: 2, redeemed: 1 }, leads: 3, conversiones: 1, tasa_canje: 0.3333 });
    if (url.endsWith("/invitaciones") && method === "GET") return ok({ invitaciones: filas });
    if (url.endsWith("/invitaciones") && method === "POST") return ok({ creadas: [{ id: "n1", codigo: "NDK-ABCD-EFGH-JKLM" }, { id: "n2", codigo: "NDK-PQRS-TUVW-XYZ2" }] });
    if (url.includes("/invitaciones/")) return ok({ ids: ["a"], omitidas: [] });
    return ok({});
  }) as unknown as typeof fetch;
});

test("al abrir no se crea ni envía nada y se ve el resumen", async () => {
  render(<Page />);
  expect((await screen.findByTestId("inv-resumen")).textContent).toMatch(/Tasa de canje: 33 %/);
  await screen.findByTestId("inv-tabla");
  expect(llamadas.filter((l) => l.method === "POST")).toEqual([]);
});

test("crear masiva con duración elegida muestra los códigos una vez", async () => {
  render(<Page />);
  fireEvent.change(screen.getByLabelText("Correos"), { target: { value: "a@b.test, c@d.test" } });
  fireEvent.change(screen.getByLabelText("Duración"), { target: { value: "60" } });
  fireEvent.click(screen.getByText("Crear 2 invitaciones (borrador)"));
  const codigos = await screen.findByTestId("inv-codigos");
  expect(within(codigos).getByText("NDK-ABCD-EFGH-JKLM")).toBeTruthy();
  const post = llamadas.find((l) => l.method === "POST" && l.url.endsWith("/invitaciones"))!;
  expect(post.body).toEqual({ core: "legal", dias: 60, campana: "lanz-legal-rd", destinatarios: [{ email: "a@b.test" }, { email: "c@d.test" }] });
});

test("aprobar y revocar (con motivo) sobre la selección", async () => {
  render(<Page />);
  fireEvent.click(await screen.findByLabelText("Seleccionar a@bufete.test"));
  fireEvent.click(screen.getByText("Aprobar"));
  expect(await screen.findByText(/1 actualizada/)).toBeTruthy();
  fireEvent.click(await screen.findByLabelText("Seleccionar a@bufete.test"));
  const revocar = screen.getByText("Revocar") as HTMLButtonElement;
  expect(revocar.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Motivo de la revocación"), { target: { value: "destinatario equivocado" } });
  fireEvent.click(revocar);
  await screen.findAllByText(/actualizada/);
  const r = llamadas.find((l) => l.url.endsWith("/invitaciones/revocar"))!;
  expect(r.body).toEqual({ ids: ["a"], motivo: "destinatario equivocado" });
});


test("al cambiar tenant no conserva códigos promocionales del anterior", async () => {
  const { rerender } = render(<Page />);
  fireEvent.change(screen.getByLabelText("Correos"), { target: { value: "a@b.test, c@d.test" } });
  fireEvent.click(screen.getByText("Crear 2 invitaciones (borrador)"));
  await screen.findByTestId("inv-codigos");
  mockTenantId = "11111111-2222-4333-8444-555555555555";
  rerender(<Page />);
  expect(screen.queryByTestId("inv-codigos")).toBeNull();
  await screen.findByTestId("inv-tabla");
});
