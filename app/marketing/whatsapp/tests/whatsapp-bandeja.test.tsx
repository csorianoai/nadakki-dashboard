/** @jest-environment jsdom */
/**
 * WA-3 · Pantalla de WhatsApp: bandeja con aprobar/rechazar y escalados, plantillas, historial y revocación.
 * Nada se envía al abrir la pantalla; aprobar dice si salió como simulación.
 */
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import Page from "@/app/marketing/whatsapp/page";

let tenantActual = "406def84-c76d-5b87-8e40-f7d412929c40";
jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: tenantActual }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);

let llamadas: Array<{ url: string; method: string; body?: string; tenant?: string }> = [];
let cola: unknown[] = [];
const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b }) as Response;

let aprobarRespuesta: Response | null = null;
beforeEach(() => {
  llamadas = [];
  aprobarRespuesta = null;
  tenantActual = "406def84-c76d-5b87-8e40-f7d412929c40";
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
    if (url.endsWith("/cola/wa_1/aprobar") && aprobarRespuesta) return aprobarRespuesta;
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

test("aprobar con status failed NO dice que se envió", async () => {
  aprobarRespuesta = ok({ message_id: "wa_1", status: "failed", dry_run: false });
  render(<Page />);
  const bandeja = await screen.findByTestId("wa-bandeja");
  fireEvent.click(await within(bandeja).findByText("Aprobar"));
  const aviso = await within(bandeja).findByRole("status");
  expect(aviso.textContent).toMatch(/falló|fallo|no se envió/i);
  expect(aviso.textContent).not.toMatch(/Aprobado y enviado/);
});

test("aprobar con status sent dice que se envió de verdad", async () => {
  aprobarRespuesta = ok({ message_id: "wa_1", status: "sent", dry_run: false });
  render(<Page />);
  const bandeja = await screen.findByTestId("wa-bandeja");
  fireEvent.click(await within(bandeja).findByText("Aprobar"));
  expect((await within(bandeja).findByRole("status")).textContent).toMatch(/enviado/i);
});

const bloqueo = (reason: string) =>
  ({ ok: false, status: 403, json: async () => ({ detail: { error: "Send blocked", reason } }) }) as Response;

test("aprobar sin ser aprobador (403 user_not_marketing_approver) explica que no tienes permiso", async () => {
  aprobarRespuesta = { ok: false, status: 403, json: async () => ({ detail: "user_not_marketing_approver" }) } as Response;
  render(<Page />);
  const bandeja = await screen.findByTestId("wa-bandeja");
  fireEvent.click(await within(bandeja).findByText("Aprobar"));
  expect((await within(bandeja).findByRole("alert")).textContent).toMatch(/no tienes permiso para aprobar/i);
});

test.each([
  ["user_not_marketing_approver", /no tienes permiso para aprobar/i],
  ["invalid_identifier", /identificador|número/i],
  ["suppression_pepper_missing", /no se pudo verificar/i],
  ["suppressed", /suprimid|lista de supresión/i],
  ["consent_unavailable", /no se pudo verificar/i],
  ["consent_missing", /sin consentimiento/i],
  ["consent_revoked", /revocó/i],
  ["motivo_nuevo_desconocido", /bloque/i],
])("403 %s con payload {detail:{error,reason}} muestra el motivo correcto", async (reason, esperado) => {
  aprobarRespuesta = bloqueo(reason);
  render(<Page />);
  const bandeja = await screen.findByTestId("wa-bandeja");
  fireEvent.click(await within(bandeja).findByText("Aprobar"));
  const texto = (await within(bandeja).findByRole("alert")).textContent ?? "";
  expect(texto).toMatch(esperado);
  if (reason !== "user_not_marketing_approver") {
    expect(texto).not.toMatch(/permiso|aprobador/i);
    expect(texto).toMatch(/no se envió/i);
  }
  if (reason === "suppression_pepper_missing" || reason === "consent_unavailable") {
    expect(texto).not.toMatch(/sin consentimiento|revoc/i);
  }
});

test("aprobar con status failed no atribuye el fallo a Meta", async () => {
  aprobarRespuesta = ok({ message_id: "wa_1", status: "failed", dry_run: false });
  render(<Page />);
  const bandeja = await screen.findByTestId("wa-bandeja");
  fireEvent.click(await within(bandeja).findByText("Aprobar"));
  expect((await within(bandeja).findByRole("status")).textContent).not.toMatch(/Meta/);
});

test("cambiar de tenant deja una sola bandeja y quita los borradores del tenant anterior", async () => {
  const err = jest.spyOn(console, "error").mockImplementation(() => {});
  tenantActual = "tenant-A";
  const { rerender } = render(<Page />);
  await screen.findByText("Hola Ana, te explico el plan");
  cola = [{ ...(cola[0] as object), id: "wa_9", body: "Borrador de tenant-B" }];
  tenantActual = "tenant-B";
  rerender(<Page />);
  await screen.findByText("Borrador de tenant-B");
  expect(screen.getAllByTestId("wa-bandeja").length).toBe(1);
  expect(screen.getAllByTestId("wa-plantillas").length).toBe(1);
  expect(screen.queryByText("Hola Ana, te explico el plan")).toBeNull();
  expect(err.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(false);
  err.mockRestore();
});
