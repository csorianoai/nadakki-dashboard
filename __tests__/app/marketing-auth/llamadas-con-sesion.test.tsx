/** @jest-environment jsdom */
/**
 * D03 · Las pantallas de Marketing llaman al API con la sesión (UAT Customer Zero: Plantillas y Segmentos daban 401).
 * El middleware del panel y el backend exigen Authorization: sin ella, la pantalla quedaba vacía con "HTTP 401".
 */
import React from "react";
import { render, waitFor } from "@testing-library/react";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }), useParams: () => ({ agentId: "a1" }),
  usePathname: () => "/marketing", useSearchParams: () => new URLSearchParams() }));

let pedidos: Array<{ url: string; auth: string | undefined }> = [];
beforeEach(() => {
  pedidos = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    pedidos.push({ url: String(url), auth: h.Authorization });
    return { ok: true, status: 200, json: async () => ({ templates: [], segments: [], data: { agents: [] }, items: [] }) } as Response;
  }) as unknown as typeof fetch;
});

const PANTALLAS: Array<[string, () => Promise<{ default: React.ComponentType }>]> = [
  ["Plantillas", () => import("@/app/marketing/templates/page")],
  ["Segmentos", () => import("@/app/marketing/segments/page")],
  ["Atribución", () => import("@/app/marketing/attribution/page")],
  ["Inteligencia competitiva", () => import("@/app/marketing/competitive/page")],
];

describe.each(PANTALLAS)("%s (D03)", (_nombre, cargar) => {
  it("todas las llamadas a /api llevan Authorization y ninguna usa el catálogo inexistente", async () => {
    const { default: Pantalla } = await cargar();
    render(<Pantalla />);
    await waitFor(() => expect(pedidos.length).toBeGreaterThan(0));
    const api = pedidos.filter((p) => p.url.includes("/api/"));
    expect(api.length).toBeGreaterThan(0);
    for (const p of api) expect(p.auth).toBe("Bearer jwt-prueba");
    expect(api.some((p) => p.url.includes("/api/catalog/marketing/agents"))).toBe(false);
  });
});
