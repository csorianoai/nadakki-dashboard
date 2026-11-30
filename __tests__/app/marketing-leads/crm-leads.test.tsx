/** @jest-environment jsdom */
/**
 * D01 · La pantalla Leads de Marketing muestra los leads del formulario del sitio (CRM M01).
 * Defecto (UAT Customer Zero F21): la pantalla leía /api/marketing/leads (social_leads) y el lead del sitio no aparecía.
 */
import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import MarketingLeadsPage from "@/app/marketing/leads/page";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "406def84-c76d-5b87-8e40-f7d412929c40" }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));
jest.mock("@/components/ui/NavigationBar", () => () => null);

const CRM = {
  web: [{
    source: "web", contact_id: "mc_1", lead_id: "a2c4", name: "Ana Pérez", email: "ana@bufete.test", phone: "+1 809 555 0100",
    company: "Bufete Pérez", line: "legal", form_kind: "demo", requests: 2, last_received_at: "2026-11-30T18:00:00Z",
    synthetic: false, consent: { advertising: "granted", analytics: "granted" }, attribution: { utm_source: "facebook", utm_campaign: "legal-rd" },
    priority: "alta",
  }],
  social: [{ source: "social", id: "sl-1", platform: "facebook", username: "abogado_rd", text: "Me interesa", status: "new", stage: "mql", created_at: null }],
};
const FICHA = {
  contact_id: "mc_1", name: "Ana Pérez", email: "ana@bufete.test", phone: null, company: "Bufete Pérez", priority: "alta",
  requests: [{ lead_id: "a2c4", line: "legal", form_kind: "demo", message: "Quiero una demo", consent_advertising: "granted", consent_analytics: "granted", received_at: null }],
  conversions: [{ action: "lead", utm_campaign: "legal-rd", occurred_at: null }],
};

let pedidos: string[] = [];
beforeEach(() => {
  pedidos = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    pedidos.push(`${url} ${(init?.headers as Record<string, string>)?.Authorization ?? "sin-auth"}`);
    const body = url.includes("/crm/leads/mc_1") ? FICHA : CRM;
    return { ok: true, status: 200, json: async () => body } as Response;
  }) as unknown as typeof fetch;
});

describe("Leads de Marketing (D01)", () => {
  it("lee el CRM nuevo con sesión y muestra el lead del sitio con prioridad, consentimiento y origen", async () => {
    render(<MarketingLeadsPage />);
    expect(await screen.findByText("Ana Pérez")).toBeTruthy();
    expect(pedidos[0]).toMatch(/^\/api\/v1\/marketing\/crm\/leads\?incluir_sinteticos=true&limite=200 Bearer jwt-prueba$/);
    expect(screen.getByText("Prioridad alta", { selector: "span" })).toBeTruthy();
    expect(screen.getByText(/facebook · legal-rd/)).toBeTruthy();
    expect(screen.getByText(/Publicidad: concedido/)).toBeTruthy();
    expect(screen.getByText("abogado_rd")).toBeTruthy();
    expect(screen.queryByText(/DEMO/)).toBeNull();
  });

  it("la ficha muestra la solicitud con su mensaje y la conversión", async () => {
    render(<MarketingLeadsPage />);
    fireEvent.click(await screen.findByText("Ana Pérez"));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    expect(screen.getByText("Quiero una demo")).toBeTruthy();
    expect(screen.getByText(/Conversiones registradas \(1\)/)).toBeTruthy();
    expect(pedidos.some((p) => p.startsWith("/api/v1/marketing/crm/leads/mc_1 Bearer"))).toBe(true);
  });

  it("ocultar los leads de prueba vuelve a pedir el CRM sin sintéticos", async () => {
    render(<MarketingLeadsPage />);
    await screen.findByText("Ana Pérez");
    fireEvent.click(screen.getByLabelText("Mostrar leads de prueba"));
    await waitFor(() => expect(pedidos.some((p) => p.includes("incluir_sinteticos=false"))).toBe(true));
  });
});
