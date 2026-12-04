"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CHAdminAccessGuard } from "@/components/credit-hub/system/CHAdminAccessGuard";
import { CockpitProvider } from "@/lib/cockpit/context";
import { CockpitShellLayout } from "@/components/cockpit/CockpitShellLayout";
import { useAuth } from "@/hooks/useAuth";

const ROL_PLATAFORMA = "platform_superadmin";

/**
 * CX-09: el token activo lleva un solo rol. Un superadmin cuyo tenant activo le da otro rol (p. ej. tenant_admin)
 * entraba a /cockpit con un token sin rol de plataforma y la consola lo sacaba. Aquí se activa el rol de
 * plataforma que ya tiene (también al entrar por URL directa) antes de pintar la consola. Si falla, se muestra
 * el error real. `require_platform_superadmin` del backend no se toca.
 */
function ActivarRolPlataforma({ children }: { children: ReactNode }) {
  const { activeRole, allRoles, isAuthenticated, isLoading, switchRole } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const intentado = useRef(false);

  const rol = (allRoles ?? []).find((r) => r.role_key === ROL_PLATAFORMA);
  const necesitaCambio =
    !isLoading && isAuthenticated && !!rol && activeRole?.role_key !== ROL_PLATAFORMA;

  useEffect(() => {
    if (!necesitaCambio || !rol || intentado.current) return;
    intentado.current = true;
    switchRole(rol.core_name, rol.role_key).then(
      (r) => {
        if (!r.ok) setError(r.error || "No se pudo activar el rol de plataforma.");
      },
      (e) => setError(e instanceof Error && e.message ? e.message : "No se pudo activar el rol de plataforma."),
    );
  }, [necesitaCambio, rol, switchRole]);

  if (error) {
    return (
      <div role="alert" className="flex min-h-[40vh] items-center justify-center p-6 text-sm text-forge-danger">
        {error}
      </div>
    );
  }
  if (necesitaCambio) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center" role="status">
        <span className="text-forge-text-muted">Activando rol de plataforma…</span>
      </div>
    );
  }
  return <>{children}</>;
}

export default function CockpitSectionLayout({ children }: { children: ReactNode }) {
  return (
    <ActivarRolPlataforma>
      <CHAdminAccessGuard>
        <CockpitProvider>
          <CockpitShellLayout>{children}</CockpitShellLayout>
        </CockpitProvider>
      </CHAdminAccessGuard>
    </ActivarRolPlataforma>
  );
}
