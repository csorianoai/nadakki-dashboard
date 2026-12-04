const mockAuth = jest.fn();
jest.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth() }));
jest.mock("@/lib/api/fetch-client", () => ({ apiFetch: jest.fn() }));
const mockToken = jest.fn();
jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => mockToken() } }));
jest.mock("@/lib/auth/jwt-decode", () => ({ decodeJWT: () => ({ tid: "tid-1" }) }));

import { render, screen, waitFor } from "@testing-library/react";
import AdminUsuariosPage from "@/app/admin/usuarios/page";
import { UsuariosAdmin } from "@/components/admin/usuarios/UsuariosAdmin";

const resp = (cuerpo: unknown, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(cuerpo) } as Response);

beforeEach(() => mockToken.mockReturnValue("a.b.c"));

describe("CX-06: la pantalla de usuarios nunca queda en blanco", () => {
  it("sin sesión explica que hay que iniciar sesión", () => {
    mockAuth.mockReturnValue({ isAuthenticated: false, isLoading: false, role: "admin" });
    render(<AdminUsuariosPage />);
    expect(screen.getByTestId("usuarios-estado")).toHaveTextContent("Inicia sesión");
  });

  it("mientras carga la sesión muestra un estado de verificación", () => {
    mockAuth.mockReturnValue({ isAuthenticated: true, isLoading: true, role: "admin" });
    render(<AdminUsuariosPage />);
    expect(screen.getByTestId("usuarios-estado")).toHaveTextContent("Verificando sesión");
  });

  it("con un rol sin permiso lo dice con el rol", () => {
    mockAuth.mockReturnValue({ isAuthenticated: true, isLoading: false, role: "viewer" });
    render(<AdminUsuariosPage />);
    const e = screen.getByTestId("usuarios-estado");
    expect(e).toHaveTextContent("no tiene permiso");
    expect(e).toHaveTextContent("viewer");
  });

  it("sin tenant en el token lo dice", async () => {
    mockToken.mockReturnValue(null);
    mockAuth.mockReturnValue({ isAuthenticated: true, isLoading: false, role: "tenant_admin" });
    render(<AdminUsuariosPage />);
    await waitFor(() => expect(screen.getByTestId("usuarios-estado")).toHaveTextContent("empresa activa"));
  });
});

describe("CX-06: errores reales del API", () => {
  const montar = (status: number, cuerpo: unknown) =>
    render(<UsuariosAdmin tenantId="t" enviar={() => resp(cuerpo, status)} />);

  it("401 pide volver a iniciar sesión", async () => {
    montar(401, { detail: "Not authenticated" });
    expect(await screen.findByTestId("usuarios-error")).toHaveTextContent("sesión expiró");
  });

  it("403 de un tenant_admin explica el permiso de plataforma", async () => {
    montar(403, { detail: "Platform admin role required" });
    const e = await screen.findByTestId("usuarios-error");
    expect(e).toHaveTextContent("permiso de plataforma");
    expect(screen.queryByTestId("usuarios-tabla")).toBeNull();
  });

  it("500 muestra el error y no una tabla vacía", async () => {
    montar(500, {});
    expect(await screen.findByTestId("usuarios-error")).toHaveTextContent("HTTP 500");
    expect(screen.queryByTestId("usuarios-vacio")).toBeNull();
  });

  it("lista vacía muestra el estado vacío con tilde", async () => {
    render(<UsuariosAdmin tenantId="t" enviar={(r) => resp(r.includes("/roles") ? { roles: [] } : { users: [] })} />);
    expect(await screen.findByTestId("usuarios-vacio")).toHaveTextContent("Sin usuarios todavía.");
  });
});
