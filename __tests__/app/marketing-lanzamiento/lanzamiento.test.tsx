/** @jest-environment jsdom */
/**
 * D06 · Lanzamiento con UNA instrucción en /marketing/run (consume POST /api/v1/marketing/launch y GET /autopilot/actions).
 * Defecto: /marketing/run solo ejecutaba journeys por ID; no había forma de lanzar desde una instrucción ni de ver el resultado.
 * Regla: nada se publica ni se gasta sin aprobación de una persona; cada pieza enlaza a la cola de aprobación (D02).
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Run from "@/app/marketing/run/page";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-de-sesion" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);

const dias = [1, 2, 3, 4, 5, 6, 7];
const lanzamiento = {
  launch_id: "11111111-1111-4111-8111-111111111111",
  status: "succeeded",
  dry_run: true,
  nada_publicado: true,
  nada_gastado: true,
  campaign_id: "lanz_abc",
  fuentes: ["https://nadakki.com/legal"],
  estrategia: { producto: "Nadakki", mercado: "despachos", audiencia: "abogados", objetivos: ["leads"], presupuesto: "segun lo declarado" },
  publicaciones: dias.map((d) => ({ id: `lz_${d}`, dia: d, publish_at: "2026-12-02T10:00:00+00:00", status: "in_review", texto: `Mensaje del día ${d}` })),
  anuncios: [{ titulo: "Anuncio uno", texto: "Texto del anuncio", hechos: ["h1"] }],
  invitaciones: [{ texto: "Te invitamos a conocer Nadakki", hechos: ["h2"] }],
  presupuesto: { kind: "plan", provider: "meta", amount: 15, currency: "USD", origen: "tope M06 aprobado por un tenant_admin" },
  seguimiento_leads: { activo: true, leads: 0, con_seguimiento: 0, origen: "real (marketing_lead_requests / marketing_lead_followups)" },
  medicion: { leads: { total: 0, origin: "real" } },
  pasos: [{ paso: "hechos_verificables", estado: "ok", motivo: "" }],
};
let acciones: Array<Record<string, unknown>>;
let llamadas: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }>;

beforeEach(() => {
  acciones = [
    { action_id: "act_1", campaign_id: "lanz_abc", action_type: "budget_increase", parameters: { amount: 15, provider: "meta", currency: "USD" }, reason: "reservar el plan", status: "proposed" },
  ];
  llamadas = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body as string | undefined });
    if (url === "/api/v1/marketing/launch" && method === "POST") return { ok: true, status: 200, json: async () => lanzamiento } as Response;
    if (url.startsWith("/api/v1/marketing/autopilot/actions/") && url.endsWith("/approve")) {
      acciones = acciones.map((a) => ({ ...a, status: "approved" }));
      return { ok: true, status: 200, json: async () => ({ action_id: "act_1", status: "approved" }) } as Response;
    }
    if (url.startsWith("/api/v1/marketing/autopilot/actions")) return { ok: true, status: 200, json: async () => ({ actions: acciones }) } as Response;
    return { ok: true, status: 200, json: async () => ({}) } as Response;
  }) as unknown as typeof fetch;
});

async function lanzar() {
  render(<Run />);
  fireEvent.change(screen.getByLabelText("Instrucción de marketing"), { target: { value: "Lanzar la captación de despachos" } });
  fireEvent.click(screen.getByText("Lanzar"));
  await screen.findByText("Mensaje del día 1");
}

describe("Lanzamiento con una instrucción (D06)", () => {
  it("envía la instrucción con la sesión y muestra estrategia, 7 publicaciones, anuncios, invitaciones, presupuesto y seguimiento", async () => {
    await lanzar();
    const l = llamadas.find((x) => x.url === "/api/v1/marketing/launch");
    expect(JSON.parse(String(l?.body))).toEqual({ instruccion: "Lanzar la captación de despachos" });
    expect(l?.headers["Authorization"]).toBe("Bearer jwt-de-sesion");
    expect(screen.getAllByTestId("publicacion")).toHaveLength(7);
    expect(screen.getByText("Anuncio uno")).toBeTruthy();
    expect(screen.getByText("Te invitamos a conocer Nadakki")).toBeTruthy();
    expect(screen.getByTestId("presupuesto").textContent).toMatch(/15/);
    expect(screen.getByTestId("presupuesto").textContent).toMatch(/plan/i);
    expect(screen.getByTestId("seguimiento").textContent).toMatch(/real/);
    expect(screen.getByText(/Nada se publicó ni se gastó/)).toBeTruthy();
  });

  it("cada publicación enlaza a la cola de aprobación (D02) y no hay botón que publique", async () => {
    await lanzar();
    const enlaces = screen.getAllByText("Revisar y aprobar en la cola");
    expect(enlaces).toHaveLength(7);
    expect(enlaces[0].closest("a")?.getAttribute("href")).toBe("/marketing/calendar/aprobaciones");
    expect(screen.queryByText(/^Publicar/)).toBeNull();
  });

  it("las acciones del autopiloto salen de GET /autopilot/actions y Aprobar llama a approve sin ejecutar", async () => {
    await lanzar();
    await screen.findByText("reservar el plan");
    expect(llamadas.some((x) => x.url.startsWith("/api/v1/marketing/autopilot/actions") && x.method === "GET")).toBe(true);
    fireEvent.click(screen.getByText("Aprobar"));
    await waitFor(() => expect(screen.getByTestId("estado-accion").textContent).toBe("Aprobada"));
    expect(llamadas.some((x) => x.url === "/api/v1/marketing/autopilot/actions/act_1/approve" && x.method === "POST")).toBe(true);
    expect(llamadas.some((x) => x.url.endsWith("/execute"))).toBe(false);
  });

  it("sin credencial el estado es REVIEW_REQUIRED con su motivo, nunca 'completado'", async () => {
    const original = global.fetch;
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/marketing/launch")
        return { ok: true, status: 200, json: async () => ({ launch_id: "x", status: "REVIEW_REQUIRED", dry_run: true, publicaciones: [], anuncios: [], invitaciones: [],
          pasos: [{ paso: "estrategia_y_contenido", estado: "REVIEW_REQUIRED", motivo: "falta credencial QA" }] }) } as Response;
      return (original as typeof fetch)(url, init);
    }) as unknown as typeof fetch;
    render(<Run />);
    fireEvent.change(screen.getByLabelText("Instrucción de marketing"), { target: { value: "algo" } });
    fireEvent.click(screen.getByText("Lanzar"));
    expect(await screen.findByText(/falta credencial QA/)).toBeTruthy();
    expect(screen.getByTestId("estado-lanzamiento").textContent).toMatch(/Requiere revisión/);
    expect(screen.queryAllByTestId("publicacion")).toHaveLength(0);
  });

  it("explica los errores del backend en palabras (403 de rol)", async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 403, json: async () => ({ detail: "marketing_role_required" }) }) as Response) as unknown as typeof fetch;
    render(<Run />);
    fireEvent.change(screen.getByLabelText("Instrucción de marketing"), { target: { value: "algo" } });
    fireEvent.click(screen.getByText("Lanzar"));
    expect(await screen.findByText(/rol de Marketing/)).toBeTruthy();
  });
});
