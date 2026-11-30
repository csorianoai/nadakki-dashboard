"use client";
/**
 * Cola de aprobación de publicaciones (D02, cierre funcional de Marketing 30-nov-2026).
 * Muestra las PUBLICACIONES reales (marketing_scheduled_posts), no solo campañas, y reutiliza los endpoints existentes:
 *   GET  /api/marketing/schedule/items                 · lista
 *   PATCH /api/marketing/schedule/items/{id}           · aprobar / rechazar / editar texto / reprogramar
 *   GET|POST|DELETE /api/marketing/schedule/approvers  · aprobadores (tenant_admin, backend M02)
 * Aprobar congela una versión inmutable en el backend; editar o reprogramar algo aprobado lo devuelve a revisión.
 * Aprobar NO publica: el programador solo publica versiones aprobadas y, hoy, está apagado.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarCheck, Check, X, Save, Loader2, UserCheck, UserMinus, ChevronLeft, ChevronRight } from "lucide-react";
import NavigationBar from "@/components/ui/NavigationBar";
import GlassCard from "@/components/ui/GlassCard";
import { useTenant } from "@/contexts/TenantContext";
import { tokenStorage } from "@/lib/auth/token-storage";

interface Pieza {
  id: string;
  body: string;
  publish_at: string;
  status: string;
  approved_version_id?: string | null;
  channel_targets?: string[] | null;
}

interface Aprobador {
  user_id: string;
  granted_by: string;
  granted_at: string;
  revoked_at: string | null;
}

const ESTADO: Record<string, { t: string; c: string }> = {
  draft: { t: "Borrador", c: "bg-white/5 text-gray-300 border-white/10" },
  in_review: { t: "En revisión", c: "bg-yellow-500/10 text-yellow-300 border-yellow-500/30" },
  approved: { t: "Aprobada", c: "bg-green-500/10 text-green-300 border-green-500/30" },
  scheduled: { t: "Programada", c: "bg-green-500/10 text-green-300 border-green-500/30" },
  rejected: { t: "Rechazada", c: "bg-red-500/10 text-red-300 border-red-500/30" },
  published: { t: "Publicada", c: "bg-blue-500/10 text-blue-300 border-blue-500/30" },
  failed: { t: "Falló", c: "bg-red-500/10 text-red-300 border-red-500/30" },
  paused: { t: "Pausada", c: "bg-white/5 text-gray-400 border-white/10" },
};

const MENSAJES: Record<string, string> = {
  user_not_marketing_approver: "No eres aprobador de Marketing en este tenant. Pide a un administrador que te designe.",
  tenant_admin_required: "Solo el administrador del tenant puede gestionar aprobadores.",
  user_not_in_tenant: "Ese usuario no es un usuario activo de este tenant.",
};

function cabeceras(tid: string): Record<string, string> {
  const h: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json", "X-Tenant-ID": tid };
  const jwt = tokenStorage.getAccessToken();
  if (jwt) h["Authorization"] = `Bearer ${jwt}`;
  return h;
}

/** Identificador del usuario de la sesión (claim `sub`). Solo para la interfaz: el backend lo valida con el token. */
function usuarioDeLaSesion(): string | null {
  const jwt = tokenStorage.getAccessToken();
  if (!jwt) return null;
  try {
    const p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const sub = JSON.parse(atob(p.padEnd(p.length + ((4 - (p.length % 4)) % 4), "="))).sub;
    return typeof sub === "string" ? sub : null;
  } catch {
    return null;
  }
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

function inicioDeSemana(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return x;
}

function aLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const z = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

export default function ColaDeAprobacionPage() {
  const { tenantId } = useTenant();
  const tid = tenantId?.trim() ?? "";
  const [desde, setDesde] = useState<Date>(() => inicioDeSemana(new Date()));
  const [piezas, setPiezas] = useState<Pieza[]>([]);
  const [aprobadores, setAprobadores] = useState<Aprobador[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [edicion, setEdicion] = useState<Record<string, { body: string; publish_at: string }>>({});
  const yo = usuarioDeLaSesion();

  const cargar = useCallback(async () => {
    if (!tid) return;
    setCargando(true);
    setError(null);
    try {
      const [ri, ra] = await Promise.all([
        fetch(`/api/marketing/schedule/items?limit=500`, { headers: cabeceras(tid) }),
        fetch(`/api/marketing/schedule/approvers`, { headers: cabeceras(tid) }),
      ]);
      if (!ri.ok) {
        setError(await detalle(ri));
        return;
      }
      const di = await ri.json();
      setPiezas(Array.isArray(di?.items) ? di.items : []);
      if (ra.ok) {
        const da = await ra.json();
        setAprobadores(Array.isArray(da?.approvers) ? da.approvers : []);
      }
    } catch (e) {
      setError((e as Error)?.message ?? "Error");
    } finally {
      setCargando(false);
    }
  }, [tid]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const hasta = useMemo(() => new Date(desde.getTime() + 7 * 86400000), [desde]);
  const semana = useMemo(
    () => piezas
      .filter((p) => {
        const t = new Date(p.publish_at).getTime();
        return t >= desde.getTime() && t < hasta.getTime();
      })
      .sort((a, b) => new Date(a.publish_at).getTime() - new Date(b.publish_at).getTime()),
    [piezas, desde, hasta],
  );
  const soyAprobador = !!yo && aprobadores.some((a) => a.user_id === yo && !a.revoked_at);

  async function cambiar(p: Pieza, cuerpo: Record<string, string>, ok: string) {
    setOcupado(p.id);
    setAviso(null);
    try {
      const res = await fetch(`/api/marketing/schedule/items/${encodeURIComponent(p.id)}`, {
        method: "PATCH", headers: cabeceras(tid), body: JSON.stringify(cuerpo),
      });
      if (!res.ok) {
        setAviso(await detalle(res));
        return;
      }
      const j = await res.json();
      setPiezas((xs) => xs.map((x) => (x.id === p.id ? { ...x, ...(j?.item ?? {}) } : x)));
      setEdicion((e) => {
        const n = { ...e };
        delete n[p.id];
        return n;
      });
      setAviso(ok);
    } finally {
      setOcupado(null);
    }
  }

  async function aprobadoresAccion(metodo: "POST" | "DELETE", userId: string) {
    setAviso(null);
    const url = metodo === "POST" ? `/api/marketing/schedule/approvers`
      : `/api/marketing/schedule/approvers/${encodeURIComponent(userId)}`;
    const res = await fetch(url, {
      method: metodo, headers: cabeceras(tid), body: metodo === "POST" ? JSON.stringify({ user_id: userId }) : undefined,
    });
    if (!res.ok) {
      setAviso(await detalle(res));
      return;
    }
    setAviso(metodo === "POST" ? "Aprobador designado." : "Aprobador retirado.");
    await cargar();
  }

  const fmtDia = (d: Date) => d.toLocaleDateString("es-DO", { day: "numeric", month: "short" });

  return (
    <div className="ndk-page ndk-fade-in">
      <NavigationBar backHref="/marketing/calendar" />
      <div className="mb-6 flex items-center gap-4">
        <div className="p-3 rounded-xl bg-emerald-500/20 border border-emerald-500/30">
          <CalendarCheck className="w-8 h-8 text-emerald-400" />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-white">Aprobación de publicaciones</h1>
          <p className="text-gray-400">Revisa, edita, reprograma y aprueba cada pieza antes de que el programador pueda publicarla.</p>
        </div>
      </div>

      <GlassCard className="p-4 mb-6">
        <p className="text-sm text-gray-300">
          Aprobar no publica nada por sí solo: el programador solo publica versiones aprobadas y únicamente cuando está activo.
          Si editas el texto o cambias la fecha de una pieza aprobada, vuelve a revisión y hay que aprobarla de nuevo.
        </p>
      </GlassCard>

      {aviso && <p className="mb-4 text-sm text-amber-300" role="status">{aviso}</p>}

      <div className="flex items-center gap-3 mb-4">
        <button aria-label="Semana anterior" onClick={() => setDesde(new Date(desde.getTime() - 7 * 86400000))}
          className="p-2 rounded-lg bg-white/5 hover:bg-white/10"><ChevronLeft className="w-5 h-5 text-gray-300" /></button>
        <span className="text-white font-medium" data-testid="rango">{fmtDia(desde)} – {fmtDia(new Date(hasta.getTime() - 86400000))}</span>
        <button aria-label="Semana siguiente" onClick={() => setDesde(new Date(desde.getTime() + 7 * 86400000))}
          className="p-2 rounded-lg bg-white/5 hover:bg-white/10"><ChevronRight className="w-5 h-5 text-gray-300" /></button>
        <span className="ml-auto text-sm text-gray-400">{semana.length} pieza(s) esta semana · {piezas.length} en total</span>
      </div>

      {cargando ? (
        <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 text-emerald-500 animate-spin" /></div>
      ) : error ? (
        <p className="text-center text-gray-400 py-16" role="alert">No se pudieron cargar las publicaciones: {error}</p>
      ) : semana.length === 0 ? (
        <p className="text-center text-gray-400 py-16">No hay publicaciones planificadas en esta semana.</p>
      ) : (
        <div className="space-y-4">
          {semana.map((p) => {
            const e = edicion[p.id];
            const est = ESTADO[(p.status || "").toLowerCase()] ?? { t: p.status, c: "bg-white/5 text-gray-300 border-white/10" };
            const ocupada = ocupado === p.id;
            return (
              <div key={p.id} data-testid="pieza">
                <GlassCard className="p-4 md:p-5">
                  <div className="flex flex-wrap items-center gap-2 mb-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full border ${est.c}`} data-testid="estado">{est.t}</span>
                    <span className="text-sm text-gray-400">
                      {new Date(p.publish_at).toLocaleString("es-DO", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {p.approved_version_id && <span className="text-xs text-gray-500">versión aprobada congelada</span>}
                  </div>
                  {e ? (
                    <div className="space-y-3">
                      <textarea aria-label="Texto de la publicación" value={e.body} rows={4}
                        onChange={(ev) => setEdicion({ ...edicion, [p.id]: { ...e, body: ev.target.value } })}
                        className="w-full p-3 bg-white/5 border border-white/10 rounded-xl text-white" />
                      <input type="datetime-local" aria-label="Fecha y hora de publicación" value={e.publish_at}
                        onChange={(ev) => setEdicion({ ...edicion, [p.id]: { ...e, publish_at: ev.target.value } })}
                        className="p-2 bg-white/5 border border-white/10 rounded-lg text-white" />
                    </div>
                  ) : (
                    <p className="text-gray-200 whitespace-pre-wrap">{p.body || <em className="text-gray-500">(sin texto)</em>}</p>
                  )}
                  <div className="flex flex-wrap gap-2 mt-4">
                    {e ? (
                      <>
                        <button disabled={ocupada} onClick={() => {
                          const cuerpo: Record<string, string> = {};
                          if (e.body !== p.body) cuerpo.body = e.body;
                          if (e.publish_at && e.publish_at !== aLocal(p.publish_at)) cuerpo.publish_at = new Date(e.publish_at).toISOString();
                          if (Object.keys(cuerpo).length === 0) {
                            setEdicion((x) => { const n = { ...x }; delete n[p.id]; return n; });
                            return;
                          }
                          void cambiar(p, cuerpo, "Cambios guardados. La pieza queda en revisión hasta que se apruebe.");
                        }} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm flex items-center gap-1">
                          <Save className="w-4 h-4" /> Guardar cambios
                        </button>
                        <button onClick={() => setEdicion((x) => { const n = { ...x }; delete n[p.id]; return n; })}
                          className="px-3 py-2 rounded-lg bg-white/5 text-gray-300 text-sm">Cancelar</button>
                      </>
                    ) : (
                      <>
                        <button disabled={ocupada} onClick={() => cambiar(p, { status: "approved" }, "Pieza aprobada: su versión quedó congelada.")}
                          className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm flex items-center gap-1">
                          <Check className="w-4 h-4" /> Aprobar
                        </button>
                        <button disabled={ocupada} onClick={() => cambiar(p, { status: "rejected" }, "Pieza rechazada.")}
                          className="px-3 py-2 rounded-lg bg-red-600/80 text-white text-sm flex items-center gap-1">
                          <X className="w-4 h-4" /> Rechazar
                        </button>
                        <button disabled={ocupada} onClick={() => setEdicion({ ...edicion, [p.id]: { body: p.body, publish_at: aLocal(p.publish_at) } })}
                          className="px-3 py-2 rounded-lg bg-white/5 text-gray-300 text-sm">Editar o reprogramar</button>
                      </>
                    )}
                    {ocupada && <Loader2 className="w-5 h-5 text-emerald-400 animate-spin self-center" />}
                  </div>
                </GlassCard>
              </div>
            );
          })}
        </div>
      )}

      <GlassCard className="p-5 mt-8">
        <h2 className="text-lg font-semibold text-white mb-1">Aprobadores</h2>
        <p className="text-sm text-gray-400 mb-4">
          Solo quien figure aquí puede aprobar. Los designa el administrador del tenant, entre usuarios activos del tenant.
          {yo ? (soyAprobador ? " Tú eres aprobador." : " Tú todavía no eres aprobador.") : ""}
        </p>
        <ul className="space-y-2 mb-4" data-testid="aprobadores">
          {aprobadores.filter((a) => !a.revoked_at).map((a) => (
            <li key={a.user_id} className="flex items-center gap-3 text-sm text-gray-300">
              <UserCheck className="w-4 h-4 text-emerald-400" />
              <span className="font-mono">{a.user_id === yo ? "Tú" : a.user_id}</span>
              <span className="text-gray-500">desde {new Date(a.granted_at).toLocaleDateString("es-DO")}</span>
              <button onClick={() => aprobadoresAccion("DELETE", a.user_id)} className="ml-auto text-red-300 flex items-center gap-1">
                <UserMinus className="w-4 h-4" /> Retirar
              </button>
            </li>
          ))}
          {aprobadores.filter((a) => !a.revoked_at).length === 0 && <li className="text-sm text-gray-500">Nadie puede aprobar todavía.</li>}
        </ul>
        {yo && !soyAprobador && (
          <button onClick={() => aprobadoresAccion("POST", yo)} className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm">
            Designarme aprobador
          </button>
        )}
      </GlassCard>
    </div>
  );
}
