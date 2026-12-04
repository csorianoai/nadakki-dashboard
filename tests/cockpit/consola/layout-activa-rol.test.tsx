const mockAuth = jest.fn();
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => mockAuth() }));
jest.mock("@/components/credit-hub/system/CHAdminAccessGuard", () => ({
  CHAdminAccessGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock("@/lib/cockpit/context", () => ({
  CockpitProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock("@/components/cockpit/CockpitShellLayout", () => ({
  CockpitShellLayout: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}));

import { render, screen, waitFor } from "@testing-library/react";
import CockpitSectionLayout from "@/app/(cockpit)/cockpit/layout";

const SUPER = { core_name: "platform", role_key: "platform_superadmin", display_name: "Superadmin" };
const TADMIN = { core_name: "tenant", role_key: "tenant_admin", display_name: "Admin" };

function pintar(auth: Record<string, unknown>) {
  mockAuth.mockReturnValue({ isAuthenticated: true, isLoading: false, switchRole: jest.fn(), ...auth });
  return render(
    <CockpitSectionLayout>
      <p>contenido</p>
    </CockpitSectionLayout>,
  );
}

describe("CX-09: /cockpit activa el rol de plataforma (también por URL directa)", () => {
  it("superadmin con token de tenant_admin: activa el rol antes de pintar la consola", async () => {
    const switchRole = jest.fn().mockResolvedValue({ ok: true });
    pintar({ activeRole: TADMIN, allRoles: [TADMIN, SUPER], switchRole });
    expect(screen.queryByTestId("shell")).toBeNull();
    await waitFor(() => expect(switchRole).toHaveBeenCalledWith("platform", "platform_superadmin"));
    expect(switchRole).toHaveBeenCalledTimes(1);
  });

  it("si el cambio de rol falla muestra el error real y no pinta la consola", async () => {
    const switchRole = jest.fn().mockResolvedValue({ ok: false, error: "Rol no disponible" });
    pintar({ activeRole: TADMIN, allRoles: [TADMIN, SUPER], switchRole });
    expect(await screen.findByRole("alert")).toHaveTextContent("Rol no disponible");
    expect(screen.queryByTestId("shell")).toBeNull();
  });

  it("ya es superadmin activo: pinta la consola sin cambiar de rol", () => {
    const switchRole = jest.fn();
    pintar({ activeRole: SUPER, allRoles: [SUPER], switchRole });
    expect(screen.getByTestId("shell")).toBeInTheDocument();
    expect(switchRole).not.toHaveBeenCalled();
  });

  it("sin rol de plataforma no intenta cambiar de rol", () => {
    const switchRole = jest.fn();
    pintar({ activeRole: TADMIN, allRoles: [TADMIN], switchRole });
    expect(switchRole).not.toHaveBeenCalled();
  });
});
