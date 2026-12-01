/** @jest-environment jsdom */
/**
 * D05 · El tope vigente no pinta 'gastado' ni 'comprometido' sin origen:
 * gastado = Manual + Real (backend mezcla ambos) y comprometido incluye plan/reserva (estimado).
 */
import React from "react";
import { render, screen, within } from "@testing-library/react";
import AnalyticsPage from "@/app/marketing/analytics/page";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);
jest.mock("recharts", () => {
  const N = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { LineChart: N, Line: N, XAxis: N, YAxis: N, CartesianGrid: N, Tooltip: N, Legend: N, ResponsiveContainer: N };
});

const BUDGET = { tenant_id: "t", proveedores: {
  meta: { tope: 50, currency: "USD", comprometido: 18.5, gastado: 15.5, disponible: 31.5,
    origen: { plan: 1, reserva: 2, manual: 12.5, live: 3 }, campanas: [] },
} };

beforeEach(() => {
  global.fetch = jest.fn(async (url: string) => {
    const u = String(url);
    const body = u.includes("/budget/summary") ? BUDGET : { leads: { total: 0, por_canal_dia: [] }, gasto: [], simulado: [], cpl: [] };
    return { ok: true, status: 200, json: async () => body } as Response;
  }) as unknown as typeof fetch;
});

describe("Tope vigente con origen por cifra (D05)", () => {
  it("desglosa gastado en Manual y Real", async () => {
    render(<AnalyticsPage />);
    const t = await screen.findByTestId("medido-tope");
    expect(within(t).getByText(/Manual 12\.50 USD/)).toBeTruthy();
    expect(within(t).getByText(/Real 3\.00 USD/)).toBeTruthy();
  });

  it("rotula comprometido como estimado (plan/reserva)", async () => {
    render(<AnalyticsPage />);
    const t = await screen.findByTestId("medido-tope");
    expect(within(t).getByText(/estimado/i)).toBeTruthy();
    expect(within(t).getByText(/Plan 1\.00 USD/)).toBeTruthy();
    expect(within(t).getByText(/Reserva 2\.00 USD/)).toBeTruthy();
  });
});
