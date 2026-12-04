/** @jest-environment jsdom */
/**
 * SW-3 · Interruptores de Marketing (#3144). La pantalla muestra el estado EFECTIVO y el motivo de cada bloqueo,
 * nunca un secreto; encender exige motivo + confirmación y manda version_esperada; apagar es inmediato; un 409
 * recarga el estado; quien no puede cambiar no ve botones. El backend decide (SW-2); aquí solo se pide.
 */
import React from "react";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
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
let respuestaHistorial: { status: number; body: unknown };
let llamadas: Array<{ url: string; method: string; body?: string; headers: Record<string, string> }>;

beforeEach(() => {
  mockTenantId = "406def84-c76d-5b87-8e40-f7d412929c40";
  mockToken = "jwt-de-sesion";
  respuestas = [];
  respuestaHistorial = { status: 200, body: { eventos: [] } };
  llamadas = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, body: init?.body as string | undefined, headers: (init?.headers ?? {}) as Record<string, string> });
    const r = method === "PUT" ? (respuestas.shift() ?? { status: 200, body: {} }) : url.endsWith("/eventos") ? respuestaHistorial : { status: 200, body: estado() };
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
  await waitFor(() => expect(llamadas.filter((l) => l.url.endsWith("/interruptores")).length).toBe(2));
  await waitFor(() => expect(llamadas.filter((l) => l.url.endsWith("/eventos")).length).toBe(2));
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
  await screen.findByText("No hay cambios registrados.");
  (original as jest.Mock).mockRejectedValueOnce(new Error("red"));
  fireEvent.click(boton);
  expect(await screen.findByText(/No se pudo confirmar el cambio/)).toBeTruthy();
  expect(await screen.findByLabelText("Apagar Envío por WhatsApp (Institución)")).toBeTruthy();
});

const evento = (extra = {}) => ({ tenant_id: null, channel: "email", old_enabled: false, new_enabled: true,
  old_version: 1, new_version: 2, actor: "aprobador", actor_role: "platform_superadmin", reason: "Motivo de prueba", created_at: "2026-12-04 12:00:00+00:00", ...extra });
test("historial muestra contrato real, alcance, actor, motivo, fecha y último cambio", async () => {
  respuestaHistorial.body = { eventos: [evento(), evento({ tenant_id: mockTenantId, old_enabled: null, actor: "institucion" })] };
  render(<Interruptores />);
  expect(await screen.findByText(/Plataforma · Apagado → Encendido/)).toBeTruthy();
  expect(screen.getByText(/Institución · Sin estado previo → Encendido/)).toBeTruthy();
  expect(screen.getByText(/aprobador \(platform_superadmin\).*2026-12-04 12:00:00\+00:00/)).toBeTruthy();
  expect(screen.getAllByText(/Motivo: Motivo de prueba/)).toHaveLength(2);
  expect(screen.getAllByText(/Último cambio: u · x/).length).toBeGreaterThan(0);
  expect(llamadas.find(l => l.url.endsWith("/eventos"))?.headers.Authorization).toBe("Bearer jwt-de-sesion");
});
test.each([403, 500])("historial HTTP %s no bloquea el estado ni inventa cambios", async status => {
  respuestaHistorial = { status, body: { detail: "rol_insuficiente" } };
  render(<Interruptores />);
  expect(await screen.findByText(status === 403 ? "Tu rol no permite consultar el historial." : "No se pudo verificar el historial.")).toBeTruthy();
  expect(screen.getByTestId("canal-email")).toBeTruthy();
});
test.each([{ eventos: [evento({ tenant_id: "otro", actor: "NO_MOSTRAR" })] }, { eventos: [evento({ new_enabled: "true" })] }, { eventos: [null] }, {}])("rechaza historial ajeno o ilegible: %j", async body => {
  respuestaHistorial.body = body; render(<Interruptores />);
  expect(await screen.findByText("No se pudo verificar el historial.")).toBeTruthy();
  expect(screen.queryByText(/NO_MOSTRAR/)).toBeNull();
});
test("un cambio recarga eventos nuevos, no solo el estado", async () => {
  render(<Interruptores />); await screen.findByText("No hay cambios registrados.");
  respuestaHistorial.body = { eventos: [evento({ actor: "CAMBIO_NUEVO" })] };
  fireEvent.click(screen.getByLabelText("Apagar Envío por WhatsApp (Institución)"));
  expect(await screen.findByText(/CAMBIO_NUEVO/)).toBeTruthy();
  expect(llamadas.filter(l => l.url.endsWith("/eventos"))).toHaveLength(2);
});
test.each(["tenant", "sesion"])("descarta historial tardío tras cambiar %s", async cambio => {
  let resolver!: (r: Response) => void;
  const normal = (global.fetch as jest.Mock).getMockImplementation()!;
  (global.fetch as jest.Mock).mockImplementation((url: string, init?: RequestInit) => url.endsWith("/eventos")
    ? new Promise<Response>(r => { resolver = r; }) : normal(url, init));
  const { rerender } = render(<Interruptores />);
  await waitFor(() => expect(resolver).toBeDefined());
  if (cambio === "tenant") { mockTenantId = "otra-institucion"; rerender(<Interruptores />); }
  else mockToken = "otra-sesion";
  await act(async () => resolver({ ok: true, status: 200, json: async () => ({ eventos: [evento({ actor: "RESPUESTA_ANTIGUA" })] }) } as Response));
  expect(screen.queryByText(/RESPUESTA_ANTIGUA/)).toBeNull();
});
test("recargar después del PUT impide que una lectura antigua sobrescriba el historial", async () => {
  let resolver!: (r: Response) => void; let lecturas = 0;
  const normal = (global.fetch as jest.Mock).getMockImplementation()!;
  (global.fetch as jest.Mock).mockImplementation((url: string, init?: RequestInit) => url.endsWith("/eventos") && ++lecturas === 1
    ? new Promise<Response>(r => { resolver = r; }) : normal(url, init));
  render(<Interruptores />); await waitFor(() => expect(resolver).toBeDefined());
  respuestaHistorial.body = { eventos: [evento({ actor: "NUEVO" })] };
  fireEvent.click(screen.getByLabelText("Apagar Envío por WhatsApp (Institución)"));
  expect(await screen.findByText(/NUEVO/)).toBeTruthy();
  await act(async () => resolver({ ok: true, status: 200, json: async () => ({ eventos: [evento({ actor: "VIEJO" })] }) } as Response));
  expect(screen.queryByText(/VIEJO/)).toBeNull(); expect(screen.getByText(/NUEVO/)).toBeTruthy();
});
test("fallo de red del historial conserva el estado y lo anuncia", async () => {
  const normal = (global.fetch as jest.Mock).getMockImplementation()!;
  (global.fetch as jest.Mock).mockImplementation((url: string, init?: RequestInit) => url.endsWith("/eventos") ? Promise.reject(new Error("red")) : normal(url, init));
  render(<Interruptores />); expect(await screen.findByText("No se pudo cargar el historial.")).toBeTruthy();
  expect(screen.getByTestId("canal-email")).toBeTruthy();
});
