"use client";
/**
 * INV-6 · Enlace a Invitaciones desde Leads, solo si el backend concede el permiso real.
 * Se consulta GET /api/v1/ops/onboarding/invitaciones-resumen (mismo contrato que el panel INV-5). El backend solo
 * responde 200 a tenant_admin, marketing_admin y platform_superadmin del tenant (`_inv_gestor`). Cualquier otra
 * respuesta, error de red o respuesta tardia de otro tenant: no hay enlace (falla en cerrado). No se decide por el rol
 * guardado en el navegador.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Ticket } from "lucide-react";
import { useTenant } from "@/contexts/TenantContext";
import { apiFetch } from "@/lib/api/fetch-client";

export default function EnlaceInvitaciones() {
  const { tenantId } = useTenant();
  const tid = tenantId?.trim() ?? "";
  const [permitido, setPermitido] = useState<string | null>(null);

  useEffect(() => {
    setPermitido(null);
    if (!tid) return;
    let vigente = true;
    const ac = new AbortController();
    apiFetch("/api/v1/ops/onboarding/invitaciones-resumen", {
      signal: ac.signal, headers: { Accept: "application/json", "X-Tenant-ID": tid } })
      .then((r) => { if (vigente && r.ok) setPermitido(tid); })
      .catch(() => { /* sin permiso verificable: sin enlace */ });
    return () => { vigente = false; ac.abort(); };
  }, [tid]);

  if (!tid || permitido !== tid) return null;
  return (
    <Link href="/marketing/leads/invitaciones"
      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-green-500/30 text-sm text-green-300 hover:bg-green-500/10">
      <Ticket className="w-4 h-4" /> Invitaciones
    </Link>
  );
}
