/** @jest-environment jsdom */
/**
 * INV-6 · Enlace a Invitaciones desde Leads, condicionado al permiso REAL. El backend decide: solo tenant_admin,
 * marketing_admin y platform_superadmin pasan `_inv_gestor` (routers/onboarding_ops_router.py:141-152). Sin 200, no hay enlace.
 */
import React from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import EnlaceInvitaciones from "@/app/marketing/leads/EnlaceInvitaciones";

let mockTenantId: string | null = "406def84-c76d-5b87-8e40-f7d412929c40";
jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: mockTenantId }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt-prueba" } }));

const resp = (status: number) => ({ ok: status >= 200 && status < 300, status, json: async () => ({}) }) as Response;
let llamadas: Array<{ url: string; headers: Headers }> = [];
const fetchCon = (f: () => Promise<Response>) => {
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    llamadas.push({ url, headers: new Headers(init?.headers ?? {}) });
    return f();
  }) as unknown as typeof fetch;
};

beforeEach(() => { mockTenantId = "406def84-c76d-5b87-8e40-f7d412929c40"; llamadas = []; });

test("con permiso (200) muestra el enlace a /marketing/leads/invitaciones", async () => {
  fetchCon(async () => resp(200));
  render(<EnlaceInvitaciones />);
  const a = await screen.findByRole("link", { name: /invitaciones/i });
  expect(a.getAttribute("href")).toBe("/marketing/leads/invitaciones");
  expect(llamadas).toHaveLength(1);
  expect(llamadas[0].url).toContain("/api/v1/ops/onboarding/invitaciones-resumen");
  expect(llamadas[0].headers.get("X-Tenant-ID")).toBe("406def84-c76d-5b87-8e40-f7d412929c40");
});

test.each([403, 401, 500, 503])("sin permiso o error (%i) no hay enlace", async (st) => {
  fetchCon(async () => resp(st));
  render(<EnlaceInvitaciones />);
  await waitFor(() => expect(llamadas).toHaveLength(1));
  await act(async () => { await Promise.resolve(); });
  expect(screen.queryByRole("link", { name: /invitaciones/i })).toBeNull();
});

test("fallo de red: no hay enlace (falla en cerrado)", async () => {
  fetchCon(async () => { throw new Error("red caida"); });
  render(<EnlaceInvitaciones />);
  await waitFor(() => expect(llamadas).toHaveLength(1));
  await act(async () => { await Promise.resolve(); });
  expect(screen.queryByRole("link", { name: /invitaciones/i })).toBeNull();
});

test("sin tenant no consulta ni muestra el enlace", async () => {
  mockTenantId = null;
  fetchCon(async () => resp(200));
  render(<EnlaceInvitaciones />);
  await act(async () => { await Promise.resolve(); });
  expect(llamadas).toHaveLength(0);
  expect(screen.queryByRole("link", { name: /invitaciones/i })).toBeNull();
});

test("una respuesta tardia de otro tenant no concede el enlace", async () => {
  let soltar: (r: Response) => void = () => {};
  fetchCon(() => new Promise<Response>((res) => { soltar = res; }));
  const { rerender } = render(<EnlaceInvitaciones />);
  await waitFor(() => expect(llamadas).toHaveLength(1));
  const soltarPrimero = soltar;
  mockTenantId = "11111111-2222-5333-8444-555555555555";
  fetchCon(async () => resp(403));
  rerender(<EnlaceInvitaciones />);
  await waitFor(() => expect(llamadas.length).toBeGreaterThanOrEqual(2));
  await act(async () => { soltarPrimero(resp(200)); await Promise.resolve(); });
  expect(screen.queryByRole("link", { name: /invitaciones/i })).toBeNull();
});

test("la pagina de Leads monta el enlace", () => {
  const src = require("fs").readFileSync(require("path").join(process.cwd(), "app/marketing/leads/page.tsx"), "utf8");
  expect(src).toMatch(/import EnlaceInvitaciones from "\.\/EnlaceInvitaciones"/);
  expect(src).toMatch(/<EnlaceInvitaciones \/>/);
});
