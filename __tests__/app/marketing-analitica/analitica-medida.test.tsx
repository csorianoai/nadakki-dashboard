/** @jest-environment jsdom */
/**
 * D05 · Analítica de Marketing con contrato medido (M07B /analytics/dashboard, M06 /budget/summary).
 * Cada cifra dice su origen (real/manual/simulado) y nunca hay un número sin origen. Sin DEMO.
 */
import React from "react";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import AnalyticsPage from "@/app/marketing/analytics/page";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);
jest.mock("recharts", () => {
  const N = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { LineChart: N, Line: N, XAxis: N, YAxis: N, CartesianGrid: N, Tooltip: N, Legend: N, ResponsiveContainer: N };
});

const DASH = {
  persisted: true, period: { desde: "2026-11-01", hasta: "2026-11-30" }, campaign_id: null,
  leads: { origin: "real", total: 3, sinteticos_excluidos: 1, por_canal: { meta: 2, google: 1 },
    por_canal_dia: [{ channel: "meta", date: "2026-11-29", leads: 2 }, { channel: "google", date: "2026-11-30", leads: 1 }] },
  fuentes: { google_ads_campaign_daily: "no_disponible" }, conversiones: [],
  gasto: [{ channel: "meta", origin: "manual", currency: "USD", spend: 12.5, impressions: 1000, clicks: 40, leads_declarados: 2, conversions: 1 }],
  simulado: [{ channel: "tiktok", origin: "simulated", currency: "USD", spend: 99, impressions: 5, clicks: 1, leads_declarados: 0, conversions: 0 }],
  cpl: [
    { channel: "meta", origin: "manual", currency: "USD", spend: 12.5, leads: 2, cpl: 6.25 },
    { channel: "google", origin: null, currency: null, spend: null, leads: 1, cpl: "no_disponible", reason: "sin_gasto_live_o_manual" },
  ],
};
const BUDGET = { tenant_id: "t", proveedores: {
  meta: { tope: 15, currency: "USD", comprometido: 12.5, gastado: 12.5, disponible: 2.5, origen: { plan: 0, reserva: 0, manual: 12.5, live: 0 }, campanas: [] },
  google: { tope: 0, currency: null, comprometido: 0, gastado: 0, disponible: 0, origen: { plan: 0, reserva: 0, manual: 0, live: 0 }, campanas: [] },
} };

let pedidos: Array<{ url: string; method: string; auth?: string; body?: string }> = [];
beforeEach(() => {
  pedidos = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    pedidos.push({ url: String(url), method: init?.method ?? "GET", auth: h.Authorization, body: init?.body as string });
    const u = String(url);
    const body = u.includes("/analytics/dashboard") ? DASH : u.includes("/budget/summary") ? BUDGET
      : u.includes("/analytics/manual") ? { status: "recorded", rows: 1, origin: "manual" } : { data: [], top_campaigns: [] };
    return { ok: true, status: 200, json: async () => body } as Response;
  }) as unknown as typeof fetch;
});

describe("Analítica medida (D05)", () => {
  it("consume dashboard M07B y budget M06 con sesión", async () => {
    render(<AnalyticsPage />);
    await screen.findByTestId("medido-leads");
    expect(pedidos.some((p) => p.url.startsWith("/api/v1/marketing/analytics/dashboard") && p.auth === "Bearer jwt-prueba")).toBe(true);
    expect(pedidos.some((p) => p.url === "/api/v1/marketing/budget/summary" && p.auth === "Bearer jwt-prueba")).toBe(true);
  });

  it("muestra leads por canal y día como reales, y el CPL con su origen o 'No disponible'", async () => {
    render(<AnalyticsPage />);
    const leads = await screen.findByTestId("medido-leads");
    expect(within(leads).getByText(/Real/)).toBeTruthy();
    expect(within(leads).getByText("2026-11-29")).toBeTruthy();
    const cpl = screen.getByTestId("medido-cpl");
    expect(within(cpl).getByText(/6\.25 USD/)).toBeTruthy();
    expect(within(cpl).getByText("Manual")).toBeTruthy();
    expect(within(cpl).getByText(/No disponible/)).toBeTruthy();
  });

  it("el gasto simulado va aparte y rotulado Simulado", async () => {
    render(<AnalyticsPage />);
    const sim = await screen.findByTestId("medido-simulado");
    expect(within(sim).getByText("Simulado")).toBeTruthy();
    expect(within(screen.getByTestId("medido-gasto")).queryByText(/tiktok/i)).toBeNull();
  });

  it("muestra el tope vigente por proveedor y avisa cuando no hay tope", async () => {
    render(<AnalyticsPage />);
    const t = await screen.findByTestId("medido-tope");
    expect(within(t).getByText(/15\.00 USD/)).toBeTruthy();
    expect(within(t).getByText(/Sin tope/)).toBeTruthy();
  });

  it("el formulario registra el gasto de Meta a mano (origen manual) y recarga", async () => {
    render(<AnalyticsPage />);
    await screen.findByTestId("medido-leads");
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-11-29" } });
    fireEvent.change(screen.getByLabelText("Campaña"), { target: { value: "camp-1" } });
    fireEvent.change(screen.getByLabelText("Gasto"), { target: { value: "12.5" } });
    fireEvent.change(screen.getByLabelText("Moneda"), { target: { value: "usd" } });
    fireEvent.change(screen.getByLabelText("Leads"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /Registrar gasto manual/ }));
    await waitFor(() => expect(pedidos.some((p) => p.method === "POST")).toBe(true));
    const post = pedidos.find((p) => p.method === "POST")!;
    expect(post.url).toBe("/api/v1/marketing/analytics/manual");
    expect(post.auth).toBe("Bearer jwt-prueba");
    const b = JSON.parse(post.body!);
    expect(b.currency).toBe("USD");
    expect(b.rows[0]).toMatchObject({ entity_id: "camp-1", metric_date: "2026-11-29", spend: 12.5, leads: 2 });
    expect(await screen.findByText(/Registrado como manual/)).toBeTruthy();
    expect(pedidos.filter((p) => p.url.includes("/analytics/dashboard")).length).toBeGreaterThan(1);
  });

  it("sin moneda no envía gasto y lo dice", async () => {
    render(<AnalyticsPage />);
    await screen.findByTestId("medido-leads");
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-11-29" } });
    fireEvent.change(screen.getByLabelText("Campaña"), { target: { value: "camp-1" } });
    fireEvent.change(screen.getByLabelText("Gasto"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /Registrar gasto manual/ }));
    expect(await screen.findByText(/Indica la moneda/)).toBeTruthy();
    expect(pedidos.some((p) => p.method === "POST")).toBe(false);
  });

  it("no hay DEMO ni cifra sin origen cuando el API falla", async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 403, json: async () => ({ detail: "x" }) }) as Response) as unknown as typeof fetch;
    render(<AnalyticsPage />);
    expect(await screen.findByText(/No se pudo leer la medición/)).toBeTruthy();
    expect(screen.queryByText(/DEMO/)).toBeNull();
    expect(screen.queryByTestId("medido-cpl")).toBeNull();
  });
});
