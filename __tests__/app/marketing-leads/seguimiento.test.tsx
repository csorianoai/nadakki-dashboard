/** @jest-environment jsdom */
/**
 * D04 / M05 · La ficha del lead muestra el seguimiento: estado, responsable, nota e historial.
 * Cada cambio es una fila nueva del historial (solo inserción); la pantalla no inventa datos:
 * lo que muestra es lo que devuelve GET/POST /api/v1/marketing/crm/leads/{id}/seguimiento.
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
let historial = [fila("fu_1", "nuevo", null, null, "2026-11-30T18:00:00Z")];
const vista = () => ({ contact_id: "mc_1", estado: historial[historial.length - 1], historial });

let llamadas: Array<{ url: string; method: string; body?: string; auth?: string }> = [];
let respuestaPost: { ok: boolean; status: number; body: unknown } | null = null;

beforeEach(() => {
  historial = [fila("fu_1", "nuevo", null, null, "2026-11-30T18:00:00Z")];
  llamadas = [];
  respuestaPost = null;
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, body: init?.body as string | undefined, auth: (init?.headers as Record<string, string>)?.Authorization });
    if (url.endsWith("/seguimiento")) {
      if (method === "POST") {
        if (respuestaPost) return { ok: respuestaPost.ok, status: respuestaPost.status, json: async () => respuestaPost!.body } as Response;
        const c = JSON.parse(init!.body as string);
        const v = historial[historial.length - 1];
        historial = [...historial, fila("fu_" + (historial.length + 1), c.estado ?? v.status, c.responsable ?? v.owner_user_id, c.nota ?? null, "2026-11-30T19:00:00Z")];
      }
      return { ok: true, status: 200, json: async () => vista() } as Response;
    }
    const body = url.includes("/crm/leads/mc_1") ? FICHA : CRM;
    return { ok: true, status: 200, json: async () => body } as Response;
  }) as unknown as typeof fetch;
});

async function abrirFicha() {
  render(<MarketingLeadsPage />);
  fireEvent.click(await screen.findByText("Ana Pérez"));
  return await screen.findByTestId("seguimiento");
}

describe("Seguimiento del lead en la ficha (D04 / M05)", () => {
  it("lee el seguimiento con sesión y muestra estado vigente e historial", async () => {
    const seg = await abrirFicha();
    await waitFor(() => expect(within(seg).getByTestId("seguimiento-estado").textContent).toMatch(/nuevo/i));
    const get = llamadas.find((l) => l.url === "/api/v1/marketing/crm/leads/mc_1/seguimiento" && l.method === "GET");
    expect(get?.auth).toBe("Bearer jwt-prueba");
    expect(within(seg).getAllByTestId("seguimiento-fila")).toHaveLength(1);
    expect(within(seg).getByText(/sistema:lead\.v1/)).toBeTruthy();
  });

  it("cambiar estado y nota envía POST y agrega una fila al historial", async () => {
    const seg = await abrirFicha();
    await within(seg).findByTestId("seguimiento-estado");
    fireEvent.change(within(seg).getByLabelText("Estado"), { target: { value: "contactado" } });
    fireEvent.change(within(seg).getByLabelText("Nota"), { target: { value: "Llamé, pidió demo el jueves" } });
    fireEvent.click(within(seg).getByRole("button", { name: "Guardar seguimiento" }));
    await waitFor(() => expect(within(seg).getAllByTestId("seguimiento-fila")).toHaveLength(2));
    const post = llamadas.find((l) => l.method === "POST")!;
    expect(post.url).toBe("/api/v1/marketing/crm/leads/mc_1/seguimiento");
    expect(post.auth).toBe("Bearer jwt-prueba");
    expect(JSON.parse(post.body!)).toEqual({ estado: "contactado", nota: "Llamé, pidió demo el jueves" });
    expect(within(seg).getByTestId("seguimiento-estado").textContent).toMatch(/contactado/i);
    expect(within(seg).getByText("Llamé, pidió demo el jueves")).toBeTruthy();
  });

  it("sin cambios no envía nada", async () => {
    const seg = await abrirFicha();
    await within(seg).findByTestId("seguimiento-estado");
    expect((within(seg).getByRole("button", { name: "Guardar seguimiento" }) as HTMLButtonElement).disabled).toBe(true);
    expect(llamadas.some((l) => l.method === "POST")).toBe(false);
  });

  it("un rechazo del servidor se dice con palabras, sin código crudo", async () => {
    const seg = await abrirFicha();
    await within(seg).findByTestId("seguimiento-estado");
    respuestaPost = { ok: false, status: 422, body: { detail: "responsable_no_es_miembro" } };
    fireEvent.change(within(seg).getByLabelText("Responsable (ID de usuario)"), { target: { value: "u-ajeno" } });
    fireEvent.click(within(seg).getByRole("button", { name: "Guardar seguimiento" }));
    const alerta = await within(seg).findByRole("alert");
    expect(alerta.textContent).toMatch(/no es miembro/i);
    expect(alerta.textContent).not.toMatch(/responsable_no_es_miembro/);
    expect(within(seg).getAllByTestId("seguimiento-fila")).toHaveLength(1);
  });
});
