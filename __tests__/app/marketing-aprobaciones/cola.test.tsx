/** @jest-environment jsdom */
/**
 * D02 · Cola de aprobación: publicaciones reales con aprobar, rechazar, editar/reprogramar y aprobadores.
 * Defecto (UAT Customer Zero N01, P0): ninguna pantalla usaba schedule/items ni approvers; el calendario solo pintaba campañas.
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Cola from "@/app/marketing/calendar/aprobaciones/page";

const YO = "047d681a-0fab-523d-a2b8-c480f87ff4f7";
const jwt = `x.${btoa(JSON.stringify({ sub: YO })).replace(/=+$/, "")}.y`;
jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => jwt } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);

const manana = new Date(Date.now() + 86400000).toISOString();
let items: Array<Record<string, unknown>>;
let aprobadores: Array<Record<string, unknown>>;
let llamadas: Array<{ url: string; method: string; body?: string }>;

beforeEach(() => {
  items = [{ id: "sp_1", body: "Nadakki Legal: plazos bajo control", publish_at: manana, status: "draft" }];
  aprobadores = [];
  llamadas = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, body: init?.body as string | undefined });
    if (url.startsWith("/api/marketing/schedule/items/") && method === "PATCH") {
      const b = JSON.parse(String(init?.body));
      if (b.status === "approved" && !aprobadores.length) {
        return { ok: false, status: 403, json: async () => ({ detail: "user_not_marketing_approver" }) } as Response;
      }
      const nuevo = b.status ?? "in_review";
      items = items.map((i) => ({ ...i, ...b, status: nuevo }));
      return { ok: true, status: 200, json: async () => ({ item: items[0] }) } as Response;
    }
    if (url === "/api/marketing/schedule/approvers" && method === "POST") {
      aprobadores = [{ user_id: YO, granted_by: YO, granted_at: new Date().toISOString(), revoked_at: null }];
      return { ok: true, status: 200, json: async () => ({ approver: true }) } as Response;
    }
    if (url.startsWith("/api/marketing/schedule/approvers")) {
      return { ok: true, status: 200, json: async () => ({ approvers: aprobadores }) } as Response;
    }
    return { ok: true, status: 200, json: async () => ({ items }) } as Response;
  }) as unknown as typeof fetch;
});

describe("Cola de aprobación (D02)", () => {
  it("muestra las publicaciones reales de la semana con su estado", async () => {
    render(<Cola />);
    expect(await screen.findByText("Nadakki Legal: plazos bajo control")).toBeTruthy();
    expect(screen.getByTestId("estado").textContent).toBe("Borrador");
    expect(llamadas.some((l) => l.url.startsWith("/api/marketing/schedule/items"))).toBe(true);
  });

  it("sin ser aprobador, aprobar explica el 403; tras designarse, aprueba", async () => {
    render(<Cola />);
    await screen.findByText("Nadakki Legal: plazos bajo control");
    fireEvent.click(screen.getByText("Aprobar"));
    expect(await screen.findByText(/No eres aprobador de Marketing/)).toBeTruthy();
    fireEvent.click(screen.getByText("Designarme aprobador"));
    await screen.findByText("Tú");
    fireEvent.click(screen.getByText("Aprobar"));
    await waitFor(() => expect(screen.getByTestId("estado").textContent).toBe("Aprobada"));
    const p = llamadas.filter((l) => l.method === "PATCH").pop();
    expect(JSON.parse(String(p?.body))).toEqual({ status: "approved" });
  });

  it("rechazar envía status=rejected", async () => {
    render(<Cola />);
    await screen.findByText("Nadakki Legal: plazos bajo control");
    fireEvent.click(screen.getByText("Rechazar"));
    await waitFor(() => expect(screen.getByTestId("estado").textContent).toBe("Rechazada"));
  });

  it("editar el texto manda solo el campo cambiado y la pieza vuelve a revisión", async () => {
    render(<Cola />);
    await screen.findByText("Nadakki Legal: plazos bajo control");
    fireEvent.click(screen.getByText("Editar o reprogramar"));
    fireEvent.change(screen.getByLabelText("Texto de la publicación"), { target: { value: "Texto nuevo" } });
    fireEvent.click(screen.getByText("Guardar cambios"));
    await waitFor(() => expect(screen.getByTestId("estado").textContent).toBe("En revisión"));
    const p = llamadas.filter((l) => l.method === "PATCH").pop();
    expect(JSON.parse(String(p?.body))).toEqual({ body: "Texto nuevo" });
  });
});
