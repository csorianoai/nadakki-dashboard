"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { decodeJWT } from "@/lib/auth/jwt-decode";
import { tokenStorage } from "@/lib/auth/token-storage";
import { UsuariosAdmin } from "@/components/admin/usuarios/UsuariosAdmin";

const ROLES_ADMIN = new Set(["owner", "admin", "tenant_admin", "platform_admin", "platform_superadmin"]);

export default function AdminUsuariosPage() {
  const { isAuthenticated, isLoading, role } = useAuth();
  const [tid, setTid] = useState<string | null>(null);

  useEffect(() => {
    // Tenant activo = el del token (claim `tid`), nunca un valor elegido por el cliente.
    const token = tokenStorage.getAccessToken();
    setTid((token && decodeJWT(token)?.tid) || null);
  }, [isAuthenticated]);

  // Nunca una pantalla en blanco: cada caso dice qué pasa (CX-06).
  const estado = (texto: string) => (
    <main className="p-6">
      <p data-testid="usuarios-estado" role="status" className="rounded border p-3">{texto}</p>
    </main>
  );
  if (isLoading) return estado("Verificando sesión…");
  if (!isAuthenticated) return estado("Inicia sesión para gestionar usuarios y roles.");
  if (!ROLES_ADMIN.has(role)) {
    return estado(`Tu rol (${role || "sin rol"}) no tiene permiso para gestionar usuarios y roles.`);
  }
  if (!tid) return estado("No se pudo determinar la empresa activa de tu sesión. Cierra sesión y vuelve a entrar.");
  return (
    <main className="p-6">
      <UsuariosAdmin tenantId={tid} />
    </main>
  );
}
