/** @jest-environment jsdom */
/**
 * D05 · El tope vigente no pinta 'gastado' ni 'comprometido' sin origen:
 * gastado = Manual + Real; comprometido = mayor por campaña entre reserva y gasto (el plan no compromete).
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

const prov = (reserva: number, manual: number, live: number, plan: number, comprometido: number) => ({ tope: 50, currency: "USD", comprometido, gastado: manual + live, disponible: 50 - comprometido,
  origen: { plan, reserva, manual, live }, campanas: [] });

function mockBudget(meta: ReturnType<typeof prov>) {
  global.fetch = jest.fn(async (url: string) => {
    const u = String(url);
    const body = u.includes("/budget/summary") ? { tenant_id: "t", proveedores: { meta } } : { leads: { total: 0, por_canal_dia: [] }, gasto: [], simulado: [], cpl: [] };
    return { ok: true, status: 200, json: async () => body } as Response;
  }) as unknown as typeof fetch;
}

describe("Tope vigente con origen por cifra (D05)", () => {
  it("caso A: comprometido viene del gasto manual, no es 'estimado'", async () => {
    mockBudget(prov(0, 12.5, 0, 0, 12.5));
    render(<AnalyticsPage />);
    const t = await screen.findByTestId("medido-tope");
    const txt = t.textContent || "";
    expect(txt).toContain("comprometido 12.50 USD");
    expect(txt).toContain("Gasto Manual 12.50");
    expect(txt).not.toMatch(/estimado/i);
  });

  it("caso B: comprometido = reserva; el plan aparece aparte como informativo", async () => {
    mockBudget(prov(20, 5, 0, 30, 20));
    render(<AnalyticsPage />);
    const t = await screen.findByTestId("medido-tope");
    const txt = t.textContent || "";
    expect(txt).toContain("comprometido 20.00 USD");
    expect(txt).toContain("Reserva 20.00");
    expect(txt).toContain("plan 30.00 USD (informativo, no compromete)");
    expect(txt).not.toMatch(/estimado/i);
  });
});
