"use client";
/** WA-3 · Bandeja: borradores pendientes (aprobar / rechazar) y conversaciones escaladas (marcar atendida).
 *  Aprobar pasa por las puertas del backend: consentimiento, supresión, interruptor del tenant y WHATSAPP_LIVE. */
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RefreshCw, UserRound, X } from "lucide-react";
import GlassCard from "@/components/ui/GlassCard";
import { BLOQUEO_GENERICO, ItemCola, MOTIVOS, MOTIVOS_BLOQUEO, waApi } from "./api";

export default function Bandeja({ tenantId }: { tenantId: string }) {
  const [items, setItems] = useState<ItemCola[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      setItems((await waApi<{ items: ItemCola[] }>(tenantId, "/cola")).items ?? []);
    } catch (e) {
      setError((e as Error).message);
      setItems([]);
    }
  }, [tenantId]);

  useEffect(() => { void cargar(); }, [cargar]);

  const accion = async (id: string, que: "aprobar" | "rechazar" | "atendido") => {
    setOcupado(id); setAviso(null); setError(null);
    try {
      const r = await waApi<{ status?: string; dry_run?: boolean }>(tenantId, `/cola/${encodeURIComponent(id)}/${que}`, { method: "POST" });
      setAviso(que === "aprobar"
        ? (r.status === "failed" ? "Aprobado, pero el envío falló. No se envió nada; revisa el estado del mensaje."
          : r.dry_run || r.status === "simulated" ? "Aprobado. Salió como simulación: el envío real está apagado."
          : r.status === "sent" ? "Aprobado y enviado de verdad." : `Aprobado. Estado del envío: ${r.status ?? "desconocido"}.`)
        : que === "rechazar" ? "Borrador rechazado. No se envió nada." : "Conversación marcada como atendida.");
      await cargar();
    } catch (e) {
      const { httpStatus, reason } = e as { httpStatus?: number; reason?: string };
      setError(que === "aprobar" && httpStatus === 403
        ? (MOTIVOS_BLOQUEO[reason ?? ""] ?? BLOQUEO_GENERICO)
        : (e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const pendientes = (items ?? []).filter((i) => i.direction === "out" && i.status === "pending_approval");
  const escalados = (items ?? []).filter((i) => i.needs_human);

  return (
    <div data-testid="wa-bandeja"><GlassCard className="p-6 mb-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-white m-0">Bandeja</h2>
        <button type="button" onClick={() => void cargar()} className="text-sm text-gray-300 inline-flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> Actualizar
        </button>
      </div>
      <p className="text-sm text-gray-400 mt-0">Ningún mensaje sale sin tu aprobación. Al aprobar se comprueba el consentimiento del contacto.</p>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {aviso && <p className="text-sm text-emerald-300" role="status">{aviso}</p>}
      {items === null ? (
        <p className="text-gray-400 text-sm inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Cargando…</p>
      ) : (
        <>
          <h3 className="text-sm font-semibold text-white mt-4">Borradores por aprobar ({pendientes.length})</h3>
          {pendientes.length === 0 && <p className="text-sm text-gray-500">No hay borradores pendientes.</p>}
          <ul className="space-y-3 list-none p-0">
            {pendientes.map((i) => (
              <li key={i.id} className="rounded-lg border border-white/10 bg-white/5 p-3">
                <p className="text-sm text-white m-0 whitespace-pre-wrap">{i.body ?? `Plantilla: ${i.template_name}`}</p>
                <p className="text-xs text-gray-500 mt-1 mb-2">Contacto {i.contact_id ?? "—"} · {new Date(i.created_at).toLocaleString("es-DO")}</p>
                <div className="flex gap-2">
                  <button type="button" disabled={ocupado === i.id} onClick={() => void accion(i.id, "aprobar")}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white inline-flex items-center gap-1 disabled:opacity-50">
                    <Check className="w-4 h-4" /> Aprobar
                  </button>
                  <button type="button" disabled={ocupado === i.id} onClick={() => void accion(i.id, "rechazar")}
                          className="rounded-lg bg-red-700 px-3 py-1.5 text-sm text-white inline-flex items-center gap-1 disabled:opacity-50">
                    <X className="w-4 h-4" /> Rechazar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <h3 className="text-sm font-semibold text-white mt-4">Para atender una persona ({escalados.length})</h3>
          {escalados.length === 0 && <p className="text-sm text-gray-500">Nadie espera atención.</p>}
          <ul className="space-y-3 list-none p-0">
            {escalados.map((i) => (
              <li key={i.id} className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 flex items-center justify-between gap-3">
                <span className="text-sm text-amber-100">{MOTIVOS[i.escalation_reason ?? ""] ?? i.escalation_reason} · contacto {i.contact_id ?? "desconocido"}</span>
                <button type="button" disabled={ocupado === i.id} onClick={() => void accion(i.id, "atendido")}
                        className="rounded-lg bg-white/10 px-3 py-1.5 text-sm text-white inline-flex items-center gap-1">
                  <UserRound className="w-4 h-4" /> Marcar atendida
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </GlassCard></div>
  );
}
