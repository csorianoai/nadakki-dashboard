/**
 * COMERCIAL-F1 (#3145): CX-07 tenant y rol visibles en la barra; CX-08 menús admin solo con rol habilitante;
 * CX-10 tildes en el aviso de instalar la app y el centro de ayuda.
 */
import fs from "fs";
import path from "path";
import { render, screen, within } from "@testing-library/react";
import { BarraSuite } from "@/components/nav/BarraSuite";
import { NAV_SECTIONS, filterSectionsForUser, userCanAccessAdminNav } from "@/components/forge/layout/forge-global-sidebar-nav";

jest.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ replace: jest.fn(), push: jest.fn() }) }));
let sesion: Record<string, unknown> = {};
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => sesion }));

const rol = (role_key: string, display_name: string) => ({ role_key, core_name: "platform", display_name });

describe("CX-07 tenant y rol en la barra", () => {
  test("con sesión muestra el nombre del tenant y el rol", () => {
    sesion = { isLoading: false, isAuthenticated: true, tenant: { id: "t1", display_name: "Mapaal Demo" }, allRoles: [rol("tenant_admin", "Administrador del tenant")] };
    render(<BarraSuite />);
    const chip = within(screen.getByTestId("barra-suite")).getByTestId("barra-suite-contexto");
    expect(chip).toHaveTextContent("Mapaal Demo");
    expect(chip).toHaveTextContent("Administrador del tenant");
  });
  test("sin rol con nombre usa una etiqueta legible, nunca la clave cruda", () => {
    sesion = { isLoading: false, isAuthenticated: true, tenant: { id: "t1", display_name: "Mapaal Demo" }, allRoles: [rol("tenant_admin", "")] };
    render(<BarraSuite />);
    expect(screen.getByTestId("barra-suite-contexto")).not.toHaveTextContent("tenant_admin");
  });
  test("sin sesión no pinta el bloque", () => {
    sesion = { isLoading: false, isAuthenticated: false, tenant: null, allRoles: [] };
    render(<BarraSuite />);
    expect(screen.queryByTestId("barra-suite-contexto")).toBeNull();
  });
});

describe("CX-08 Administración solo con rol habilitante", () => {
  test.each(["tenant_admin", "platform_superadmin"])("%s ve Administración", (k) => {
    const roles = [rol(k, k)];
    expect(userCanAccessAdminNav(roles)).toBe(true);
    const adm = filterSectionsForUser(NAV_SECTIONS, roles, ["marketing"], userCanAccessAdminNav(roles)).find((s) => s.id === "admin");
    expect(adm?.children.length ?? 0).toBeGreaterThan(0);
  });
  test.each(["marketing_manager", "agent", "viewer", "banker"])("%s no ve ni una entrada de Administración", (k) => {
    const roles = [rol(k, k)];
    expect(userCanAccessAdminNav(roles)).toBe(false);
    const adm = filterSectionsForUser(NAV_SECTIONS, roles, ["marketing"], userCanAccessAdminNav(roles)).find((s) => s.id === "admin");
    expect(adm?.children.length ?? 0).toBe(0);
  });
});

describe("CX-10 tildes", () => {
  const leer = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8");
  test("aviso de instalar la app", () => {
    const t = leer("components/pwa/PWAInstallPrompt.tsx");
    expect(t).toContain("acceso rápido");
    expect(t).not.toMatch(/acceso rapido/);
  });
  test("centro de ayuda: textos visibles con tildes y signos de apertura", () => {
    const t = leer("components/ui/HelpCenter.tsx");
    expect(t).toContain("¿Cómo creo una campaña de marketing?");
    expect(t).toContain("¿Cómo puedo ayudarte?");
    expect(t).toContain("¡Hola!");
    expect(t).not.toMatch(/"Como /);
    expect(t).not.toMatch(/[Nn]avegacion de la plataforma/);
    expect(t).not.toMatch(/Crear campanas|de campanas|una campana de marketing/);
    // Cualquier «campana(s)» visible sin ñ falla; solo se permite la clave de emparejamiento normalizada.
    const visible = t.split("\n").filter((l) => !l.includes('q.includes("campana")')).join("\n");
    expect(visible).not.toMatch(/\bcampanas?\b/i);
    expect(t).not.toMatch(/En linea/);
  });
});
