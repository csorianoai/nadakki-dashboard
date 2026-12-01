/** @jest-environment jsdom */
/**
 * D06 · "Aprobar" por borrador (la tarjeta pide Aprobar por borrador Y por accion).
 * Aprobar un borrador usa el PATCH de la cola D02 (status=approved) y NUNCA publica ni ejecuta nada.
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Run from "@/app/marketing/run/page";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-de-sesion" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);

let llamadas: Array<{ url: string; method: string; body?: string }>;

beforeEach(() => {
  llamadas = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, body: init?.body as string | undefined });
    if (url === "/api/v1/marketing/launch")
      return { ok: true, status: 200, json: async () => ({ status: "succeeded", campaign_id: "c1", nada_publicado: true, nada_gastado: true,
        publicaciones: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: `lz_${d}`, dia: d, status: "in_review", texto: `Mensaje del día ${d}` })) }) } as Response;
    if (url.startsWith("/api/marketing/schedule/items/") && method === "PATCH")
      return { ok: true, status: 200, json: async () => ({ item: { id: "lz_1", status: "approved" } }) } as Response;
    return { ok: true, status: 200, json: async () => ({ actions: [] }) } as Response;
  }) as unknown as typeof fetch;
});

async function lanzar() {
  render(<Run />);
  fireEvent.change(screen.getByLabelText("Instrucción de marketing"), { target: { value: "Captar despachos" } });
  fireEvent.click(screen.getByText("Lanzar"));
  await screen.findByText("Mensaje del día 1");
}

describe("Aprobar por borrador (D06)", () => {
  it("cada una de las 7 publicaciones tiene su botón Aprobar y aprobar solo hace PATCH approved en la cola", async () => {
    await lanzar();
    const botones = screen.getAllByRole("button", { name: "Aprobar borrador" });
    expect(botones).toHaveLength(7);
    fireEvent.click(botones[0]);
    await waitFor(() => expect(screen.getAllByTestId("estado-borrador")[0].textContent).toBe("Aprobado"));
    const p = llamadas.find((x) => x.method === "PATCH");
    expect(p?.url).toBe("/api/marketing/schedule/items/lz_1");
    expect(JSON.parse(String(p?.body))).toEqual({ status: "approved" });
    expect(llamadas.some((x) => /publish|execute/.test(x.url))).toBe(false);
    expect(screen.getAllByRole("button", { name: "Aprobar borrador" })).toHaveLength(6);
  });

  it("si la cola rechaza (no eres aprobador) lo explica en palabras y el borrador sigue pendiente", async () => {
    await lanzar();
    const base = global.fetch as jest.Mock;
    global.fetch = jest.fn(async (url: string, init?: RequestInit) =>
      init?.method === "PATCH"
        ? ({ ok: false, status: 403, json: async () => ({ detail: "user_not_marketing_approver" }) } as Response)
        : base(url, init)) as unknown as typeof fetch;
    fireEvent.click(screen.getAllByRole("button", { name: "Aprobar borrador" })[0]);
    expect(await screen.findByText(/No eres aprobador de Marketing/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Aprobar borrador" })).toHaveLength(7);
  });
});
