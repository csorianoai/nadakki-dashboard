"use client";
/**
 * INV-5 · Panel de invitaciones (backend INV-4 #3154, servicio #3148, tablas #3146).
 * Crear individual o masiva (borrador) → aprobar → marcar enviada (la marca quien la envió) → canje/uso/conversiones.
 * Esta pantalla NO envía nada: los códigos se muestran una sola vez al crearlos para copiarlos.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Loader2, RefreshCw, Ticket } from "lucide-react";
import NavigationBar from "@/components/ui/NavigationBar";
import GlassCard from "@/components/ui/GlassCard";
import { useTenant } from "@/contexts/TenantContext";
import { apiFetch } from "@/lib/api/fetch-client";

type Invitacion = {
  id: string; core: string; campaign: string | null; recipient_email: string | null; recipient_name: string | null;
  code_hint: string | null; duration_days: number; status: string; expires_at: string; redeemed_at: string | null;
  revoke_reason: string | null; reminders_sent: number;
};
type Resumen = { por_estado: Record<string, number>; leads: number; conversiones: number; tasa_canje: number };

const BASE = "/api/v1/ops/onboarding";
const ESTADOS: Record<string, string> = { draft: "Borrador", approved: "Aprobada", sent: "Enviada", redeemed: "Canjeada",
                                          revoked: "Revocada", expired: "Vencida" };

async function llamar<T>(tenantId: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(`${BASE}${path}`, { ...init, headers: { Accept: "application/json",
    "Content-Type": "application/json", "X-Tenant-ID": tenantId.trim() } });
  const json = (await res.json().catch(() => null)) as { detail?: unknown } | null;
  if (!res.ok) throw new Error(typeof json?.detail === "string" ? json.detail : `HTTP ${res.status}`);
  return json as T;
}

export default function InvitacionesPage() {
  const { tenantId } = useTenant();
  const tid = tenantId?.trim() ?? "";
  return <InvitacionesTenant key={tid} tid={tid} />;
}

function InvitacionesTenant({ tid }: { tid: string }) {
  const [lista, setLista] = useState<Invitacion[] | null>(null);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [codigos, setCodigos] = useState<Array<{ id: string; codigo: string }>>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [emails, setEmails] = useState("");
  const [dias, setDias] = useState(30);
  const [campana, setCampana] = useState("lanz-legal-rd");
  const [motivo, setMotivo] = useState("");
  const ocupado = useRef(false);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    if (!tid) return;
    setError(null);
    try {
      const [l, r] = await Promise.all([llamar<{ invitaciones: Invitacion[] }>(tid, "/invitaciones"),
                                        llamar<Resumen>(tid, "/invitaciones-resumen")]);
      setLista(l.invitaciones ?? []);
      setResumen(r);
    } catch (e) { setError((e as Error).message); setLista([]); }
  }, [tid]);
  useEffect(() => { void cargar(); }, [cargar]);

  const destinatarios = useMemo(() => emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean)
    .map((email) => ({ email })), [emails]);

  const crear = async () => {
    if (!tid || ocupado.current || destinatarios.length === 0 || destinatarios.length > 500) return;
    ocupado.current = true; setGuardando(true);
    setError(null); setAviso(null);
    try {
      const r = await llamar<{ creadas: Array<{ id: string; codigo: string }> }>(tid, "/invitaciones", { method: "POST",
        body: JSON.stringify({ core: "legal", dias, campana: campana || null, destinatarios }) });
      setCodigos(r.creadas);
      setEmails("");
      setAviso(`${r.creadas.length} invitación(es) en borrador. Copia los códigos ahora: no se vuelven a mostrar.`);
      await cargar();
    } catch (e) { setError((e as Error).message); }
    finally { ocupado.current = false; setGuardando(false); }
  };

  const transicion = async (accion: "aprobar" | "enviadas" | "revocar") => {
    if (!tid || ocupado.current || sel.size === 0 || (accion === "revocar" && motivo.trim().length < 3)) return;
    ocupado.current = true; setGuardando(true);
    setError(null); setAviso(null);
    try {
      const r = await llamar<{ ids: string[]; omitidas: string[] }>(tid, `/invitaciones/${accion}`, { method: "POST",
        body: JSON.stringify({ ids: [...sel], canal: accion === "enviadas" ? "manual" : undefined,
                               motivo: accion === "revocar" ? motivo : undefined }) });
      setAviso(`${r.ids.length} actualizada(s)${r.omitidas.length ? `, ${r.omitidas.length} sin cambio por su estado` : ""}.`);
      setSel(new Set()); setMotivo("");
      await cargar();
    } catch (e) { setError((e as Error).message); }
    finally { ocupado.current = false; setGuardando(false); }
  };

  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="ndk-page ndk-fade-in">
      <NavigationBar backHref="/marketing/leads" />
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-white flex items-center gap-2"><Ticket className="w-8 h-8 text-emerald-400" /> Invitaciones</h1>
        <p className="text-gray-400 mt-1">Acceso promocional de 14, 30 o 60 días. Nada se envía desde aquí: aprueba, envíala por tu canal y márcala como enviada.</p>
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {aviso && <p className="text-sm text-emerald-300" role="status">{aviso}</p>}

      <GlassCard className="p-6 mb-6">
        <h2 className="text-lg font-semibold text-white mt-0">Resumen</h2>
        {resumen ? (
          <div data-testid="inv-resumen" className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm text-white">
            <span>Enviadas: {(resumen.por_estado.sent ?? 0) + (resumen.por_estado.redeemed ?? 0) + (resumen.por_estado.expired ?? 0)}</span>
            <span>Canjeadas: {resumen.por_estado.redeemed ?? 0}</span>
            <span>Leads: {resumen.leads} · Conversiones: {resumen.conversiones}</span>
            <span>Tasa de canje: {Math.round(resumen.tasa_canje * 100)} %</span>
          </div>
        ) : <p className="text-sm text-gray-500">Sin datos.</p>}
      </GlassCard>

      <GlassCard className="p-6 mb-6">
        <h2 className="text-lg font-semibold text-white mt-0">Nueva invitación</h2>
        <label className="block text-xs text-gray-500">Correos (uno o varios, separados por coma o salto de línea)
          <textarea aria-label="Correos" rows={3} value={emails} onChange={(e) => setEmails(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white" />
        </label>
        <div className="flex flex-wrap gap-2 mt-2 items-center">
          <select aria-label="Duración" value={dias} onChange={(e) => setDias(Number(e.target.value))}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white">
            {[14, 30, 60].map((d) => <option key={d} value={d}>{d} días</option>)}
          </select>
          <input aria-label="Campaña" value={campana} onChange={(e) => setCampana(e.target.value)}
                 className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white" />
          <button type="button" disabled={!tid || guardando || destinatarios.length === 0 || destinatarios.length > 500} onClick={() => void crear()}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white disabled:opacity-50">
            Crear {destinatarios.length > 1 ? `${destinatarios.length} invitaciones` : "invitación"} (borrador)
          </button>
        </div>
        {codigos.length > 0 && (
          <ul data-testid="inv-codigos" className="list-none p-0 mt-3 space-y-1">
            {codigos.map((c) => (
              <li key={c.id} className="text-sm text-white inline-flex items-center gap-2 w-full">
                <code>{c.codigo}</code>
                <button type="button" aria-label={`Copiar ${c.codigo}`} onClick={() => void navigator.clipboard?.writeText(c.codigo)}
                        className="text-gray-300"><Copy className="w-4 h-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </GlassCard>

      <GlassCard className="p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white m-0">Invitaciones</h2>
          <button type="button" onClick={() => void cargar()} className="text-sm text-gray-300 inline-flex items-center gap-2"><RefreshCw className="w-4 h-4" /> Actualizar</button>
        </div>
        <div className="flex flex-wrap gap-2 my-3">
          <button type="button" disabled={!tid || guardando || sel.size === 0} onClick={() => void transicion("aprobar")} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white disabled:opacity-50">Aprobar</button>
          <button type="button" disabled={!tid || guardando || sel.size === 0} onClick={() => void transicion("enviadas")} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm text-white disabled:opacity-50">Marcar enviada</button>
          <input aria-label="Motivo de la revocación" placeholder="Motivo para revocar" value={motivo} onChange={(e) => setMotivo(e.target.value)}
                 className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white" />
          <button type="button" disabled={!tid || guardando || sel.size === 0 || motivo.trim().length < 3} onClick={() => void transicion("revocar")} className="rounded-lg bg-red-700 px-3 py-1.5 text-sm text-white disabled:opacity-50">Revocar</button>
        </div>
        {lista === null ? <p className="text-sm text-gray-400 inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Cargando…</p>
          : lista.length === 0 ? <p className="text-sm text-gray-500">Todavía no hay invitaciones.</p> : (
          <table className="w-full text-sm text-white" data-testid="inv-tabla">
            <thead><tr className="text-gray-400 text-left"><th></th><th>Destinatario</th><th>Código</th><th>Días</th><th>Estado</th><th>Vence</th><th>Recordatorios</th></tr></thead>
            <tbody>
              {lista.map((i) => (
                <tr key={i.id}>
                  <td><input type="checkbox" aria-label={`Seleccionar ${i.recipient_email ?? i.id}`} checked={sel.has(i.id)} onChange={() => alternar(i.id)} /></td>
                  <td>{i.recipient_email ?? i.recipient_name ?? "—"}</td>
                  <td>…{i.code_hint}</td>
                  <td>{i.duration_days}</td>
                  <td>{ESTADOS[i.status] ?? i.status}{i.revoke_reason ? ` (${i.revoke_reason})` : ""}</td>
                  <td>{new Date(i.expires_at).toLocaleDateString("es-DO")}</td>
                  <td>{i.reminders_sent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </GlassCard>
    </div>
  );
}
