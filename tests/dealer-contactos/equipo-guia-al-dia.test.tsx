/**
 * Cowork 28-nov: tras desactivar o reactivar un vendedor en Equipo, la guia de primeros pasos de Autos seguia
 * mostrando lo guardado en la pestana ("6 de 6, vendedores: 2"). Cambiar el equipo tiene que olvidar ese dato (y la
 * marca de cerrada) y avisar a las tarjetas montadas.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { apiFetch } from "@/lib/api/fetch-client";
import { EquipoPantalla } from "@/app/autos/dealer/contactos/equipo/EquipoPantalla";
import { CONFIG_CORES } from "@/lib/agents/onboarding/cores";
import { EVENTO_PROGRESO } from "@/lib/agents/onboarding/progreso";

jest.mock("@/lib/api/fetch-client", () => ({ apiFetch: jest.fn() }));
const apiFetchMock = apiFetch as jest.Mock;
const ok = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
const VENDE = { user_id: "u-2", email: "vende@a.com", is_active: true, autos_role: "dealer_vendedor", is_admin: false, is_self: false };

const DATOS = CONFIG_CORES.autos.claveDatos("");
const CERRADA = CONFIG_CORES.autos.claveCerrada("");
let eventos: Event[] = [];
const oir = (e: Event) => eventos.push(e);

beforeEach(() => {
  apiFetchMock.mockReset();
  eventos = [];
  window.addEventListener(EVENTO_PROGRESO, oir);
  window.sessionStorage.setItem(DATOS, JSON.stringify({ completados: 6, total: 6 }));
  window.sessionStorage.setItem(CERRADA, "6");
});
afterEach(() => {
  window.removeEventListener(EVENTO_PROGRESO, oir);
  window.sessionStorage.clear();
});

test("desactivar olvida la guia guardada y avisa progreso", async () => {
  apiFetchMock
    .mockResolvedValueOnce(ok({ items: [VENDE] }))
    .mockResolvedValueOnce(ok({ status: "deactivated", user_id: "u-2", is_active: false }))
    .mockResolvedValue(ok({ items: [{ ...VENDE, is_active: false }] }));
  render(<EquipoPantalla />);
  fireEvent.click(await screen.findByRole("button", { name: "Desactivar" }));
  fireEvent.click(screen.getByRole("button", { name: /sí, desactivar/i }));
  await screen.findByText(/quedó desactivado/i);
  expect(window.sessionStorage.getItem(DATOS)).toBeNull();
  expect(window.sessionStorage.getItem(CERRADA)).toBeNull();
  expect(eventos).toHaveLength(1);
});

test("reactivar (volver a invitar) tambien la olvida; si ya estaba, no toca nada", async () => {
  apiFetchMock
    .mockResolvedValueOnce(ok({ items: [{ ...VENDE, is_active: false }] }))
    .mockResolvedValueOnce(ok({ status: "reactivated", user_id: "u-2", email: "vende@a.com", dealer_id: "d", is_active: true,
      must_change_password: true, temporary_password: "Temp-1" }))
    .mockResolvedValue(ok({ items: [VENDE] }));
  const { unmount } = render(<EquipoPantalla />);
  await screen.findByText("vende@a.com");
  fireEvent.change(screen.getByLabelText(/correo del vendedor/i), { target: { value: "vende@a.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Invitar" }));
  await screen.findByText(/lo volvimos a activar/i);
  expect(window.sessionStorage.getItem(DATOS)).toBeNull();
  expect(eventos).toHaveLength(1);
  unmount();

  window.sessionStorage.setItem(DATOS, "x");
  eventos = [];
  apiFetchMock.mockReset();
  apiFetchMock
    .mockResolvedValueOnce(ok({ items: [VENDE] }))
    .mockResolvedValueOnce(ok({ status: "already_member", user_id: "u-2", email: "vende@a.com", dealer_id: "d",
      is_active: true, must_change_password: false, temporary_password: null }))
    .mockResolvedValue(ok({ items: [VENDE] }));
  render(<EquipoPantalla />);
  await screen.findByText("vende@a.com");
  fireEvent.change(screen.getByLabelText(/correo del vendedor/i), { target: { value: "vende@a.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Invitar" }));
  await screen.findByText(/ya estaba en tu equipo/i);
  await waitFor(() => expect(window.sessionStorage.getItem(DATOS)).toBe("x"));
  expect(eventos).toHaveLength(0);
});
