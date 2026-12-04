/** @jest-environment jsdom */
/**
 * SW-3 · Interruptores de Marketing (#3144). La pantalla muestra el estado EFECTIVO y el motivo de cada bloqueo,
 * nunca un secreto; encender exige motivo + confirmación y manda version_esperada; apagar es inmediato; un 409
 * recarga el estado; quien no puede cambiar no ve botones. El backend decide (SW-2); aquí solo se pide.
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Interruptores from "@/app/marketing/integrations/interruptores/page";

let mockTenantId = "406def84-c76d-5b87-8e40-f7d412929c40";
let mockToken = "jwt-de-sesion";
jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: mockTenantId }) }));
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => mockToken } }));

const meta = (encendido: boolean, version: number) => ({ encendido, version, motivo: null, actualizado_por: "u", actualizado_en: "x" });
function estado(o: Record<string, unknown> = {}) {
  return {
    tenant_id: "406def84-c76d-5b87-8e40-f7d412929c40", esquema_aplicado: true, kill_switch_global: null,
    master: { global: meta(true, 1), tenant: null },
    canales: [
      { canal: "email", permitido: false, motivo: "tenant_master_apagado", capas: [], credencial_disponible: true, global: meta(true, 1), tenant: null },
      { canal: "whatsapp", permitido: false, motivo: "env_WHATSAPP_LIVE_apagado", capas: [], credencial_disponible: false, global: null, tenant: meta(true, 3) },
    ],
    stripe: { modo: "solo_lectura", motivo: "reparacion pendiente #3126", credencial_disponible: true },
    puede_cambiar_tenant: true, puede_cambiar_global: false, ...o,
  };
}
let respuestas: Array<{ status: number; body: unknown }>;
let llamadas: Array<{ url: string; method: string; body?: string; headers: Record<string, string> }>;

beforeEach(() => {
  mockTenantId = "406def84-c76d-5b87-8e40-f7d412929c40";
  mockToken = "jwt-de-sesion";
  respuestas = [];
  llamadas = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, body: init?.body as string | undefined, headers: (init?.headers ?? {}) as Record<string, string> });
    const r = method === "PUT" ? (respuestas.shift() ?? { status: 200, body: {} }) : { status: 200, body: estado() };
    return { ok: r.status < 400, status: r.status, json: async () => r.body } as Response;
  }) as unknown as typeof fetch;
});

test("muestra estado efectivo, motivo legible, credencial sí/no y Stripe solo lectura, sin secretos", async () => {
  render(<Interruptores />);
  const email = await screen.findByTestId("canal-email");
  expect(email.textContent).toContain("Bloqueado");
  expect(email.textContent).toContain("Interruptor principal de tu institución: apagado.");
  expect(email.textContent).toContain("Credencial del servidor: disponible");
  expect(screen.getByTestId("canal-whatsapp").textContent).toContain("La variable WHATSAPP_LIVE está apagada en el servidor.");
  expect(screen.getByTestId("canal-stripe").textContent).toContain("Solo lectura");
  expect(llamadas[0]).toMatchObject({ url: "/api/v1/marketing/interruptores", method: "GET" });
  expect(llamadas[0].headers.Authorization).toBe("Bearer jwt-de-sesion");
});

test("encender exige motivo y confirmación y envía version_esperada y alcance del tenant", async () => {
  render(<Interruptores />);
  fireEvent.click(await screen.findByLabelText("Encender Envío de correo (Institución)"));
  const boton = screen.getByText("Confirmar y encender") as HTMLButtonElement;
  expect(boton.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Lanzamiento Legal RD" } });
  expect(boton.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/Confirmo que esto permite acciones reales/));
  fireEvent.click(boton);
  await waitFor(() => expect(llamadas.some((l) => l.method === "PUT")).toBe(true));
  const put = llamadas.find((l) => l.method === "PUT")!;
  expect(put.url).toBe("/api/v1/marketing/interruptores/email");
  expect(JSON.parse(put.body!)).toEqual({ encendido: true, version_esperada: 0, alcance: "tenant", motivo: "Lanzamiento Legal RD", confirmar: true });
});

test("apagar es inmediato con la versión vigente; un 409 avisa y recarga", async () => {
  respuestas.push({ status: 409, body: { detail: { error: "version_conflict", version_actual: 4 } } });
  render(<Interruptores />);
  fireEvent.click(await screen.findByLabelText("Apagar Envío por WhatsApp (Institución)"));
  expect(await screen.findByText(/Otra persona cambió este interruptor/)).toBeTruthy();
  const put = llamadas.find((l) => l.method === "PUT")!;
  expect(JSON.parse(put.body!)).toEqual({ encendido: false, version_esperada: 3, alcance: "tenant", motivo: null, confirmar: false });
  expect(llamadas.filter((l) => l.method === "GET").length).toBe(2);
});

test("sin permiso no hay botones y la parada de emergencia se anuncia", async () => {
  (global.fetch as jest.Mock).mockImplementation(async () => ({
    ok: true, status: 200, json: async () => estado({ puede_cambiar_tenant: false, kill_switch_global: "kill_switch_global" }),
  }));
  render(<Interruptores />);
  expect(await screen.findByText(/Parada de emergencia global activa/)).toBeTruthy();
  expect(screen.queryByText("Encender")).toBeNull();
  expect(screen.queryByText("Apagar")).toBeNull();
});

test("cambiar de institución descarta la confirmación y bloquea un tenant no coincidente", async () => {
  const { rerender } = render(<Interruptores />);
  fireEvent.click(await screen.findByLabelText("Encender Envío de correo (Institución)"));
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Prueba" } });
  fireEvent.click(screen.getByLabelText(/Confirmo que esto permite acciones reales/));
  mockTenantId = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  rerender(<Interruptores />);
  expect(await screen.findByText(/No se pudo verificar la institución/)).toBeTruthy();
  expect(screen.queryByText("Confirmar y encender")).toBeNull();
  expect(llamadas.some(l => l.method === "PUT")).toBe(false);
});

test("un token cambiado desde la lectura impide modificar con una confirmación anterior", async () => {
  render(<Interruptores />);
  fireEvent.click(await screen.findByLabelText("Encender Envío de correo (Institución)"));
  fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Prueba" } });
  fireEvent.click(screen.getByLabelText(/Confirmo que esto permite acciones reales/));
  mockToken = "jwt-nueva-sesion";
  fireEvent.click(screen.getByText("Confirmar y encender"));
  expect(await screen.findByText(/La sesión cambió/)).toBeTruthy();
  expect(llamadas.some(l => l.method === "PUT")).toBe(false);
});

test("sin esquema aplicado no aparecen acciones de modificación", async () => {
  (global.fetch as jest.Mock).mockImplementation(async () => ({
    ok: true, status: 200, json: async () => estado({ esquema_aplicado: false }),
  }));
  render(<Interruptores />);
  expect(await screen.findByText(/migración de interruptores no está aplicada/)).toBeTruthy();
  expect(screen.queryByText("Encender")).toBeNull();
  expect(screen.queryByText("Apagar")).toBeNull();
});

test("fallo de red al modificar no se interpreta como éxito", async () => {
  const original = global.fetch;
  (global.fetch as jest.Mock).mockImplementationOnce(async (url: string, init?: RequestInit) => ({
    ok: true, status: 200, json: async () => estado(),
  }));
  render(<Interruptores />);
  const boton = await screen.findByLabelText("Apagar Envío por WhatsApp (Institución)");
  (original as jest.Mock).mockRejectedValueOnce(new Error("red"));
  fireEvent.click(boton);
  expect(await screen.findByText(/No se pudo confirmar el cambio/)).toBeTruthy();
  expect(await screen.findByLabelText("Apagar Envío por WhatsApp (Institución)")).toBeTruthy();
});
