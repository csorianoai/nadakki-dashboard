"use client";
/**
 * Lanzamiento con UNA instrucción (D06, cierre funcional de Marketing 30-nov-2026).
 * Consume POST /api/v1/marketing/launch (A02) y GET/POST /api/v1/marketing/autopilot/actions (M07A).
 * Todo llega como borrador: nada se publica ni se gasta sin la aprobación de una persona. "Aprobar" una acción
 * solo la marca aprobada; NO la ejecuta. Las publicaciones se aprueban en la cola de aprobación (D02).
 */
import { useCallback, useState } from "react";
import Link from "next/link";
import { Loader2, Rocket, Check } from "lucide-react";
import GlassCard from "@/components/ui/GlassCard";
import { useTenant } from "@/contexts/TenantContext";
import { tokenStorage } from "@/lib/auth/token-storage";

const COLA = "/marketing/calendar/aprobaciones";
const BASE = "/api/v1/marketing";

interface Pieza { texto?: string; titulo?: string; id?: string; dia?: number; status?: string; publish_at?: string }
interface Paso { paso: string; estado: string; motivo: string }
interface Accion { action_id: string; action_type: string; reason?: string; status: string; parameters?: Record<string, unknown> }
interface Lanzamiento {
  launch_id?: string; status: string; campaign_id?: string; fuentes?: string[];
  nada_publicado?: boolean; nada_gastado?: boolean;
  estrategia?: Record<string, unknown>;
  publicaciones?: Pieza[]; anuncios?: Pieza[]; invitaciones?: Pieza[];
  presupuesto?: { kind?: string; provider?: string; amount?: number; currency?: string; origen?: string };
  seguimiento_leads?: { activo?: boolean; leads?: number; con_seguimiento?: number; origen?: string };
  medicion?: { leads?: { total?: number; origin?: string } };
  pasos?: Paso[];
}

const ESTADO_LANZ: Record<string, string> = {
  succeeded: "Borradores listos para aprobar",
  REVIEW_REQUIRED: "Requiere revisión",
  failed: "Falló",
};
const ESTADO_ACCION: Record<string, string> = { proposed: "Propuesta", approved: "Aprobada", rejected: "Rechazada", executed: "Ejecutada", rolled_back: "Revertida" };
const MENSAJES: Record<string, string> = {
  marketing_role_required: "Tu usuario no tiene un rol de Marketing (editor o aprobador). Pide a un administrador que te lo asigne.",
  instruccion_required: "Escribe una instrucción.",
  user_not_marketing_approver: "No eres aprobador de Marketing en este tenant. Pide a un administrador que te designe.",
  action_not_found: "La acción ya no existe.",
};

function cabeceras(): Record<string, string> {
  const h: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
  const jwt = tokenStorage.getAccessToken();
  if (jwt) h["Authorization"] = `Bearer ${jwt}`;
  return h;
}

async function detalle(res: Response): Promise<string> {
  try {
    const j = await res.json();
    const d = typeof j?.detail === "string" ? j.detail : "";
    return MENSAJES[d] ?? (d || `HTTP ${res.status}`);
  } catch {
    return `HTTP ${res.status}`;
  }
}

function Seccion({ titulo, children, testId }: { titulo: string; children: React.ReactNode; testId?: string }) {
  return (
    <GlassCard className="p-5">
      <h2 className="text-lg font-semibold text-white m-0 mb-3">{titulo}</h2>
      <div data-testid={testId}>{children}</div>
    </GlassCard>
  );
}

export default function Lanzamiento() {
  const { tenantId } = useTenant();
  const [instruccion, setInstruccion] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [r, setR] = useState<Lanzamiento | null>(null);
  const [acciones, setAcciones] = useState<Accion[]>([]);
  const [errorAcciones, setErrorAcciones] = useState<string | null>(null);
  const [aprobando, setAprobando] = useState<string | null>(null);
  const [aprobados, setAprobados] = useState<Record<string, true>>({});
  const [errorBorrador, setErrorBorrador] = useState<string | null>(null);

  const cargarAcciones = useCallback(async (campaignId?: string) => {
    setErrorAcciones(null);
    try {
      const q = campaignId ? `?campaign_id=${encodeURIComponent(campaignId)}` : "";
      const res = await fetch(`${BASE}/autopilot/actions${q}`, { headers: cabeceras(), cache: "no-store" });
      if (!res.ok) throw new Error(await detalle(res));
      const j = await res.json();
      setAcciones(Array.isArray(j?.actions) ? j.actions : []);
    } catch (e) {
      setAcciones([]);
      setErrorAcciones((e as Error).message);
    }
  }, []);

  const lanzar = async () => {
    if (!instruccion.trim()) {
      setError(MENSAJES.instruccion_required);
      return;
    }
    setCargando(true);
    setError(null);
    setR(null);
    setAcciones([]);
    setAprobados({});
    setErrorBorrador(null);
    try {
      const res = await fetch(`${BASE}/launch`, { method: "POST", headers: cabeceras(), body: JSON.stringify({ instruccion: instruccion.trim() }) });
      if (!res.ok) {
        setError(await detalle(res));
        return;
      }
      const j = (await res.json()) as Lanzamiento;
      setR(j);
      if (j.campaign_id) await cargarAcciones(j.campaign_id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  };

  const aprobar = async (id: string) => {
    setAprobando(id);
    setErrorAcciones(null);
    try {
      const res = await fetch(`${BASE}/autopilot/actions/${encodeURIComponent(id)}/approve`, { method: "POST", headers: cabeceras() });
      if (!res.ok) {
        setErrorAcciones(await detalle(res));
        return;
      }
      setAcciones((a) => a.map((x) => (x.action_id === id ? { ...x, status: "approved" } : x)));
    } finally {
      setAprobando(null);
    }
  };

  /** Aprobar un borrador = el PATCH de la cola D02 (status=approved). No publica: la publicación es de la cola. */
  const aprobarBorrador = async (id: string) => {
    setAprobando(id);
    setErrorBorrador(null);
    try {
      const res = await fetch(`/api/marketing/schedule/items/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { ...cabeceras(), "X-Tenant-ID": tenantId?.trim() ?? "" },
        body: JSON.stringify({ status: "approved" }),
      });
      if (!res.ok) {
        setErrorBorrador(await detalle(res));
        return;
      }
      setAprobados((a) => ({ ...a, [id]: true }));
    } finally {
      setAprobando(null);
    }
  };

  const motivos = (r?.pasos ?? []).filter((p) => p.estado !== "ok" && p.motivo);
  const pres = r?.presupuesto;
  const seg = r?.seguimiento_leads;

  return (
    <div className="mb-10">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-white m-0">Lanzar marketing con una instrucción</h2>
        <p className="text-gray-400 mt-1 m-0">
          Escribe qué quieres lograr. Se genera estrategia, 7 publicaciones, anuncios, invitaciones, plan de presupuesto y seguimiento.
          Todo queda como borrador: nada se publica ni se gasta hasta que una persona lo apruebe.
        </p>
      </div>

      <GlassCard className="p-5 mb-4">
        <label className="block text-sm text-gray-300">
          Instrucción de marketing
          <textarea
            className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white"
            rows={3}
            maxLength={2000}
            value={instruccion}
            onChange={(e) => setInstruccion(e.target.value)}
            placeholder="Ej.: Lanzar la captación de despachos en marzo"
          />
        </label>
        <button
          type="button"
          onClick={() => void lanzar()}
          disabled={cargando || !tenantId?.trim()}
          className="mt-3 inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {cargando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
          Lanzar
        </button>
        {error && <p className="text-sm text-red-400 mt-2 m-0">{error}</p>}
      </GlassCard>

      {r && (
        <div className="space-y-4">
          <GlassCard className="p-5">
            <p className="m-0 text-white">
              Estado: <span data-testid="estado-lanzamiento" className="font-semibold">{ESTADO_LANZ[r.status] ?? r.status}</span>
            </p>
            {r.nada_publicado && r.nada_gastado && (
              <p className="text-sm text-emerald-300 mt-1 m-0">Nada se publicó ni se gastó: todo está en borrador, pendiente de tu aprobación.</p>
            )}
            {motivos.map((p) => (
              <p key={p.paso} className="text-sm text-amber-300 mt-1 m-0">{p.paso}: {p.motivo}</p>
            ))}
          </GlassCard>

          {r.estrategia && (
            <Seccion titulo="Estrategia">
              <dl className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm m-0">
                {Object.entries(r.estrategia).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-gray-500 capitalize">{k}</dt>
                    <dd className="text-gray-200 m-0">{Array.isArray(v) ? v.join(", ") : String(v)}</dd>
                  </div>
                ))}
              </dl>
              {r.fuentes?.length ? <p className="text-xs text-gray-500 mt-2 m-0">Fuentes: {r.fuentes.join(", ")}</p> : null}
            </Seccion>
          )}

          {!!r.publicaciones?.length && (
            <Seccion titulo="Publicaciones (7 días)">
              {errorBorrador && <p className="text-sm text-amber-300 m-0 mb-2">{errorBorrador}</p>}
              <ul className="list-none p-0 m-0 space-y-3">
                {r.publicaciones.map((p, i) => (
                  <li key={p.id ?? i} data-testid="publicacion" className="rounded-lg border border-white/10 bg-white/5 p-3">
                    <p className="text-xs text-gray-500 m-0">Día {p.dia ?? i + 1} · {p.publish_at ?? ""} · Borrador en revisión</p>
                    <p className="text-sm text-gray-200 mt-1 mb-2 whitespace-pre-wrap">{p.texto}</p>
                    <div className="flex flex-wrap items-center gap-3">
                      <Link href={COLA} className="text-sm text-violet-300 hover:text-violet-200">Revisar y aprobar en la cola</Link>
                      {p.id && aprobados[p.id] ? (
                        <span data-testid="estado-borrador" className="text-sm text-emerald-300">Aprobado</span>
                      ) : (
                        p.id && (
                          <button
                            type="button"
                            onClick={() => void aprobarBorrador(p.id as string)}
                            disabled={aprobando === p.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-sm text-white disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" /> Aprobar borrador
                          </button>
                        )
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Seccion>
          )}

          {!!r.anuncios?.length && (
            <Seccion titulo="Anuncios (borrador, sin gasto)">
              {r.anuncios.map((a, i) => (
                <div key={i} className="mb-2 text-sm">
                  <p className="text-white font-medium m-0">{a.titulo}</p>
                  <p className="text-gray-300 m-0">{a.texto}</p>
                </div>
              ))}
            </Seccion>
          )}

          {!!r.invitaciones?.length && (
            <Seccion titulo="Invitaciones (borrador, sin envío)">
              {r.invitaciones.map((a, i) => (
                <p key={i} className="text-sm text-gray-300 m-0 mb-2">{a.texto}</p>
              ))}
            </Seccion>
          )}

          {pres && (
            <Seccion titulo="Plan de presupuesto" testId="presupuesto">
              <p className="text-sm text-gray-200 m-0">
                {pres.kind ?? "plan"}: {pres.amount} {pres.currency} en {pres.provider}. Origen: {pres.origen}. Es un plan: no se reservó ni se gastó nada.
              </p>
            </Seccion>
          )}

          {seg && (
            <Seccion titulo="Seguimiento de leads" testId="seguimiento">
              <p className="text-sm text-gray-200 m-0">
                {seg.activo ? "Activo" : "Inactivo"} · leads: {seg.leads ?? 0} · con seguimiento: {seg.con_seguimiento ?? 0} · origen: {seg.origen}
              </p>
            </Seccion>
          )}

          <Seccion titulo="Acciones del autopiloto (pendientes de aprobación)">
            {errorAcciones && <p className="text-sm text-amber-300 m-0 mb-2">{errorAcciones}</p>}
            {acciones.length === 0 && !errorAcciones && <p className="text-sm text-gray-500 m-0">Sin acciones propuestas.</p>}
            {acciones.map((a) => (
              <div key={a.action_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/5 p-3 mb-2">
                <div className="text-sm">
                  <p className="text-gray-200 m-0">{a.reason}</p>
                  <p className="text-xs text-gray-500 m-0">
                    {a.action_type} · <span data-testid="estado-accion">{ESTADO_ACCION[a.status] ?? a.status}</span>
                  </p>
                </div>
                {a.status === "proposed" && (
                  <button
                    type="button"
                    onClick={() => void aprobar(a.action_id)}
                    disabled={aprobando === a.action_id}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" /> Aprobar
                  </button>
                )}
              </div>
            ))}
            <p className="text-xs text-gray-500 m-0">Aprobar no ejecuta ni gasta: la ejecución es un paso aparte.</p>
          </Seccion>
        </div>
      )}

    </div>
  );
}
