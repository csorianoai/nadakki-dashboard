/** CX-08: la portada no ofrece accesos /admin/* a quien la sidebar no se los muestra. */
import { render } from "@testing-library/react";
import HomePage from "@/app/page";

type Rol = { role_key: string; core_name: string; display_name: string };
let auth: { allRoles: Rol[]; tenant: { subscribed_cores: string[] } | null; isLoading: boolean; isAuthenticated: boolean };
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));

const rol = (role_key: string, core_name = "marketing"): Rol => ({ role_key, core_name, display_name: role_key });
const hrefs = () => Array.from(document.querySelectorAll("a")).map((a) => a.getAttribute("href") ?? "");

beforeEach(() => {
  (globalThis as unknown as { fetch: unknown }).fetch = jest.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });
});

const montar = (r: Rol) => {
  auth = { allRoles: [r], tenant: { subscribed_cores: ["marketing", "credit", "sic"] }, isLoading: false, isAuthenticated: true };
  render(<HomePage />);
};

describe("CX-08 portada", () => {
  test.each(["viewer", "marketing_manager", "banker"])("%s no ve accesos /admin", (k) => {
    montar(rol(k));
    expect(hrefs().filter((h) => h.startsWith("/admin"))).toEqual([]);
  });

  test("tenant_admin ve Billing pero no Admin Gates", () => {
    montar(rol("tenant_admin"));
    const h = hrefs();
    expect(h).toContain("/admin/billing");
    expect(h).not.toContain("/admin/gates");
  });

  test("platform_superadmin ve ambos", () => {
    montar(rol("platform_superadmin", "platform"));
    const h = hrefs();
    expect(h).toContain("/admin/billing");
    expect(h).toContain("/admin/gates");
  });
});
