/** @jest-environment jsdom */
/**
 * D04 parte 2/2 · Borradores de correo del seguimiento con "Aprobar y enviar" (backend M05 2/2 · N02).
 * Nada se envía sin la aprobación de una persona; la pantalla dice si fue envío real o vista previa,
 * con lo que devuelve POST .../seguimiento/correo/{run_id}/aprobar.
 */
import React from "react";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import MarketingLeadsPage from "@/app/marketing/leads/page";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);

const CRM = {
  web: [{
    source: "web", contact_id: "mc_1", lead_id: "a2c4", name: "Ana Pérez", email: "ana@bufete.test", phone: null,
    company: "Bufete Pérez", line: "legal", form_kind: "demo", requests: 1, last_received_at: null, synthetic: false,
    consent: { advertising: "granted", analytics: "granted" }, attribution: {}, priority: "alta",
  }],
  social: [],
};
const FICHA = {
  contact_id: "mc_1", name: "Ana Pérez", email: "ana@bufete.test", phone: null, company: "Bufete Pérez", priority: "alta",
  requests: [], conversions: [],
};
const fila = (id: string, status: string, owner: string | null, note: string | null, created_at: string) =>
  ({ id, lead_id: "a2c4", status, owner_user_id: owner, note, due_at: null, created_by: "sistema:lead.v1", created_at });
const H0 = fila("fu_1", "nuevo", null, null, "2026-11-30T18:00:00Z");
let correos: Array<{ run_id: string; status: string; subject: string | null; created_at: string | null }> = [];
let aprobar: { ok: boolean; status: number; body: unknown } | null = null;
let llamadas: Array<{ url: string; method: string; auth?: string }> = [];
const vista = (extra: object = {}) => ({ contact_id: "mc_1", estado: H0, historial: [H0], correos, ...extra });

beforeEach(() => {
  correos = [{ run_id: "jr_1", status: "pending_approval", subject: "Gracias por tu interés en Nadakki Legal", created_at: "2026-11-30T18:05:00Z" }];
  aprobar = null;
  llamadas = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, auth: (init?.headers as Record<string, string>)?.Authorization });
    if (url.includes("/seguimiento/correo/")) {
      if (aprobar) return { ok: aprobar.ok, status: aprobar.status, json: async () => aprobar!.body } as Response;
      correos = correos.map((c) => (c.run_id === "jr_1" ? { ...c, status: "preview" } : c));
      return { ok: true, status: 200, json: async () => vista({ correo: { run_id: "jr_1", status: "preview", dry_run: true, subject: correos[0].subject, message_id: null } }) } as Response;
    }
    if (url.endsWith("/seguimiento")) return { ok: true, status: 200, json: async () => vista() } as Response;
    const body = url.includes("/crm/leads/mc_1") ? FICHA : CRM;
    return { ok: true, status: 200, json: async () => body } as Response;
  }) as unknown as typeof fetch;
});

async function abrirCorreos() {
  render(<MarketingLeadsPage />);
  fireEvent.click(await screen.findByText("Ana Pérez"));
  return await screen.findByTestId("correos-seguimiento");
}

test("el borrador pendiente se muestra con Aprobar y enviar y nada se envía al abrir la ficha", async () => {
  const caja = await abrirCorreos();
  expect(within(caja).getByText("Gracias por tu interés en Nadakki Legal")).toBeTruthy();
  expect(within(caja).getByText("Pendiente de aprobación")).toBeTruthy();
  expect(within(caja).getByRole("button", { name: "Aprobar y enviar" })).toBeTruthy();
  expect(llamadas.some((l) => l.url.includes("/aprobar"))).toBe(false);
});

test("aprobar llama al endpoint del borrador con la sesión y muestra que fue vista previa, no envío real", async () => {
  const caja = await abrirCorreos();
  fireEvent.click(within(caja).getByRole("button", { name: "Aprobar y enviar" }));
  await waitFor(() => expect(within(caja).getByTestId("correo-resultado").textContent).toContain("Vista previa: no se envió"));
  const post = llamadas.find((l) => l.url.endsWith("/api/v1/marketing/crm/leads/mc_1/seguimiento/correo/jr_1/aprobar"));
  expect(post?.method).toBe("POST");
  expect(post?.auth).toBe("Bearer jwt-prueba");
  expect(within(caja).queryByRole("button", { name: "Aprobar y enviar" })).toBeNull();
});

test("un envío real se rotula como envío real con el id del mensaje", async () => {
  aprobar = { ok: true, status: 200, body: vista({ correos: [{ ...correos[0], status: "sent" }], correo: { run_id: "jr_1", status: "sent", dry_run: false, subject: "x", message_id: "sg-123" } }) };
  const caja = await abrirCorreos();
  fireEvent.click(within(caja).getByRole("button", { name: "Aprobar y enviar" }));
  await waitFor(() => expect(within(caja).getByTestId("correo-resultado").textContent).toContain("Enviado (envío real)"));
  expect(within(caja).getByTestId("correo-resultado").textContent).toContain("sg-123");
});

test("sin rol aprobador el rechazo del servidor se explica con palabras y el borrador sigue pendiente", async () => {
  aprobar = { ok: false, status: 403, body: { detail: "approver_role_required" } };
  const caja = await abrirCorreos();
  fireEvent.click(within(caja).getByRole("button", { name: "Aprobar y enviar" }));
  expect(await within(caja).findByRole("alert")).toHaveProperty("textContent", "Solo un administrador de marketing puede aprobar el envío.");
  expect(within(caja).getByText("Pendiente de aprobación")).toBeTruthy();
});

test("sin borradores lo dice y no hay botón de envío", async () => {
  correos = [];
  const caja = await abrirCorreos();
  expect(within(caja).getByText("No hay borradores de correo para este lead.")).toBeTruthy();
  expect(within(caja).queryByRole("button")).toBeNull();
});

test("aprobar un correo no borra la nota ni el estado que el usuario está editando sin guardar", async () => {
  render(<MarketingLeadsPage />);
  fireEvent.click(await screen.findByText("Ana Pérez"));
  const seg = await screen.findByTestId("seguimiento");
  await within(seg).findByTestId("correos-seguimiento");
  const nota = seg.querySelector("textarea") as HTMLTextAreaElement;
  fireEvent.change(nota, { target: { value: "Llamar el jueves" } });
  fireEvent.click(within(seg).getByRole("button", { name: "Aprobar y enviar" }));
  await waitFor(() => expect(within(seg).getByTestId("correo-resultado").textContent).toContain("Vista previa"));
  expect(nota.value).toBe("Llamar el jueves");
});
