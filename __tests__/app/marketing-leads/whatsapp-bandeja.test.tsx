/** @jest-environment jsdom */
/**
 * WA-3 · Pantalla de WhatsApp: bandeja con aprobar/rechazar y escalados, plantillas, historial y revocación.
 * Nada se envía al abrir la pantalla; aprobar dice si salió como simulación.
 */
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import Page from "@/app/marketing/whatsapp/page";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);

let llamadas: Array<{ url: string; method: string; body?: string; tenant?: string }> = [];
let cola: unknown[] = [];
const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as Response;

beforeEach(() => {
  llamadas = [];
  cola = [
    { id: "wa_1", direction: "out", contact_id: "mc_1", kind: "text", body: "Hola Ana, te explico el plan", template_name: null,
      status: "pending_approval", needs_human: false, escalation_reason: null, created_at: "2026-12-02T12:00:00Z" },
    { id: "wa_2", direction: "in", contact_id: null, kind: "inbound", body: null, template_name: null,
      status: "received", needs_human: true, escalation_reason: "pide_persona", created_at: "2026-12-02T12:01:00Z" },
  ];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, body: init?.body as string, tenant: new Headers(init?.headers).get("X-Tenant-ID") ?? undefined });
    if (url.endsWith("/config")) return ok({ status: "not_configured", whatsapp_live_enabled: false });
    if (url.endsWith("/cola")) return ok({ items: cola });
    if (url.endsWith("/cola/wa_1/aprobar")) { cola = cola.slice(1); return ok({ message_id: "wa_1", status: "simulated", dry_run: true }); }
    if (url.endsWith("/cola/wa_1/rechazar")) { cola = cola.slice(1); return ok({ message_id: "wa_1", action: "rechazar" }); }
    if (url.endsWith("/plantillas")) return ok({ plantillas: method === "GET" ? [{ name: "invitacion_legal", language: "es", category: "marketing", meta_status: "approved", param_count: 1 }] : [] });
    if (url.includes("/historial")) return ok({ contact_id: "mc_1", consentimiento: "granted", mensajes: [] });
    if (url.includes("/consentimiento/revocar")) return ok({ contact_id: "mc_1", revocado: true, suprimido: true, borradores_rechazados: 1 });
    return ok({});
  }) as unknown as typeof fetch;
});

test("al abrir no se aprueba ni envía nada y se ve el envío real apagado", async () => {
  render(<Page />);
  const bandeja = await screen.findByTestId("wa-bandeja");
  await within(bandeja).findByText("Hola Ana, te explico el plan");
  expect(screen.getByTestId("wa-envio-real").textContent).toMatch(/Apagado/);
  expect(within(bandeja).getByText(/Pide hablar con una persona/)).toBeTruthy();
  expect(llamadas.filter((l) => l.method === "POST")).toEqual([]);
  expect(llamadas.every((l) => l.tenant === "406def84-c76d-5b87-8e40-f7d412929c40")).toBe(true);
});

test("aprobar avisa que salió como simulación", async () => {
  render(<Page />);
  const bandeja = await screen.findByTestId("wa-bandeja");
  fireEvent.click(await within(bandeja).findByText("Aprobar"));
  expect(await within(bandeja).findByText(/simulación/)).toBeTruthy();
  expect(llamadas.some((l) => l.method === "POST" && l.url.endsWith("/cola/wa_1/aprobar"))).toBe(true);
});

test("rechazar no envía y quita el borrador", async () => {
  render(<Page />);
  const bandeja = await screen.findByTestId("wa-bandeja");
  fireEvent.click(await within(bandeja).findByText("Rechazar"));
  expect(await within(bandeja).findByText(/No se envió nada/)).toBeTruthy();
  await waitFor(() => expect(within(bandeja).queryByText("Hola Ana, te explico el plan")).toBeNull());
});

test("plantillas muestran su estado en Meta", async () => {
  render(<Page />);
  const p = await screen.findByTestId("wa-plantillas");
  expect(await within(p).findByText("Aprobada por Meta")).toBeTruthy();
});

test("revocar exige motivo y llama al backend", async () => {
  render(<Page />);
  const h = await screen.findByTestId("wa-historial");
  fireEvent.change(within(h).getByLabelText("ID del contacto"), { target: { value: "mc_1" } });
  fireEvent.click(within(h).getByText("Ver historial"));
  const boton = await within(h).findByText("Revocar consentimiento");
  expect((boton as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(within(h).getByLabelText("Motivo de la revocación"), { target: { value: "lo pidió por teléfono" } });
  fireEvent.click(boton);
  expect(await within(h).findByText(/Borradores rechazados: 1/)).toBeTruthy();
  const post = llamadas.find((l) => l.url.includes("/consentimiento/revocar"));
  expect(JSON.parse(post!.body!)).toEqual({ motivo: "lo pidió por teléfono" });
});


test("cambiar el contacto invalida el historial y la autorización de revocación anterior", async () => {
  render(<Page />);
  const h = await screen.findByTestId("wa-historial");
  fireEvent.change(within(h).getByLabelText("ID del contacto"), { target: { value: "mc_1" } });
  fireEvent.click(within(h).getByText("Ver historial"));
  await within(h).findByText("Revocar consentimiento");
  fireEvent.change(within(h).getByLabelText("Motivo de la revocación"), { target: { value: "solicitud del contacto" } });
  fireEvent.change(within(h).getByLabelText("ID del contacto"), { target: { value: "mc_2" } });
  expect(within(h).queryByText("Revocar consentimiento")).toBeNull();
  expect(llamadas.some((l) => l.url.includes("/consentimiento/revocar"))).toBe(false);
});
