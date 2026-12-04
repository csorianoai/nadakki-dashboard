"use client";
/**
 * Leads de Marketing (D01, cierre funcional 30-nov-2026).
 * Fuente: GET /api/v1/marketing/crm/leads (M01): formulario del sitio (lead.v1) deduplicado por contacto,
 * mas los leads de redes (social_leads) aparte. La prioridad es una regla fija del backend (no "AI score").
 * Los leads sinteticos (pruebas) se marcan y pueden ocultarse. El mensaje libre solo se ve en la ficha.
 */
import { useCallback, useEffect, useState } from "react";
import { Target, Users, Search, Mail, Building, Loader2, Phone, Globe, MessageCircle, X, ShieldCheck } from "lucide-react";
import NavigationBar from "@/components/ui/NavigationBar";
import GlassCard from "@/components/ui/GlassCard";
import StatCard from "@/components/ui/StatCard";
import { useTenant } from "@/contexts/TenantContext";
import { tokenStorage } from "@/lib/auth/token-storage";
import SeguimientoLead from "./SeguimientoLead";
import EnlaceInvitaciones from "./EnlaceInvitaciones";

type Prioridad = "alta" | "media" | "baja";

interface LeadWeb {
  source: "web";
  contact_id: string;
  lead_id: string;
  name: string | null;
  email: string;
  phone: string | null;
  company: string | null;
  line: string;
  form_kind: string;
  requests: number;
  last_received_at: string | null;
  synthetic: boolean;
  consent: { advertising: string; analytics: string };
  attribution: Record<string, string | null>;
  priority: Prioridad;
}

interface LeadSocial {
  source: "social";
  id: string;
  platform: string | null;
  username: string | null;
  text: string;
  status: string | null;
  stage: string | null;
  created_at: string | null;
}

interface Ficha {
  contact_id: string;
  name: string | null;
  email: string;
  phone: string | null;
  company: string | null;
  priority: Prioridad;
  requests: Array<Record<string, unknown>>;
  conversions: Array<Record<string, unknown>>;
}

const PRIORIDAD: Record<Prioridad, string> = {
  alta: "bg-red-500/10 text-red-300 border-red-500/30",
  media: "bg-yellow-500/10 text-yellow-300 border-yellow-500/30",
  baja: "bg-blue-500/10 text-blue-300 border-blue-500/30",
};

const CONSENT: Record<string, string> = { granted: "concedido", denied: "denegado", unknown: "sin dato" };

function cabeceras(tenantId: string): Record<string, string> {
  const h: Record<string, string> = { Accept: "application/json", "X-Tenant-ID": tenantId };
  const jwt = tokenStorage.getAccessToken();
  if (jwt) h["Authorization"] = `Bearer ${jwt}`;
  return h;
}

function fecha(v: string | null | undefined): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" });
}

export default function MarketingLeadsPage() {
  const { tenantId } = useTenant();
  const [web, setWeb] = useState<LeadWeb[]>([]);
  const [social, setSocial] = useState<LeadSocial[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filtro, setFiltro] = useState<"todos" | Prioridad>("todos");
  const [conPruebas, setConPruebas] = useState(true);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [fichaError, setFichaError] = useState<string | null>(null);

  useEffect(() => {
    const tid = tenantId?.trim();
    if (!tid) {
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ incluir_sinteticos: String(conPruebas), limite: "200" });
        const res = await fetch(`/api/v1/marketing/crm/leads?${qs}`, { headers: cabeceras(tid), signal: ac.signal });
        if (!res.ok) {
          setError(`HTTP ${res.status}`);
          return;
        }
        const data = await res.json();
        setWeb(Array.isArray(data?.web) ? data.web : []);
        setSocial(Array.isArray(data?.social) ? data.social : []);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") setError((err as Error)?.message ?? "Error");
      } finally {
        setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [tenantId, conPruebas]);

  const abrirFicha = useCallback(async (contactId: string) => {
    const tid = tenantId?.trim();
    if (!tid) return;
    setFichaError(null);
    try {
      const res = await fetch(`/api/v1/marketing/crm/leads/${encodeURIComponent(contactId)}`, { headers: cabeceras(tid) });
      if (!res.ok) {
        setFichaError(`No se pudo abrir la ficha (HTTP ${res.status}).`);
        return;
      }
      setFicha(await res.json());
    } catch (err) {
      setFichaError((err as Error)?.message ?? "Error");
    }
  }, [tenantId]);

  const q = search.trim().toLowerCase();
  const visibles = web.filter((l) => {
    const texto = `${l.name ?? ""} ${l.company ?? ""} ${l.email}`.toLowerCase();
    return (!q || texto.includes(q)) && (filtro === "todos" || l.priority === filtro);
  });
  const alta = web.filter((l) => l.priority === "alta").length;
  const reales = web.filter((l) => !l.synthetic).length;
  const conConsentimiento = web.filter((l) => !l.synthetic && l.consent?.advertising === "granted").length;

  return (
    <div className="ndk-page ndk-fade-in">
      <NavigationBar backHref="/marketing" />

      <div className="mb-8 flex items-center gap-4">
        <div className="p-3 rounded-xl bg-green-500/20 border border-green-500/30">
          <Target className="w-8 h-8 text-green-400" />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-white">Leads</h1>
          <p className="text-gray-400">Formulario del sitio y redes sociales, con consentimiento y origen de cada lead</p>
        </div>
        <div className="ml-auto"><EnlaceInvitaciones /></div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 text-green-500 animate-spin" />
        </div>
      ) : error ? (
        <div className="text-center py-20" role="alert">
          <Target className="w-12 h-12 text-gray-600 mx-auto mb-4" />
          <p className="text-gray-400">No se pudieron cargar los leads.</p>
          <p className="text-gray-600 text-sm mt-1">{error}</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-8">
            <StatCard value={web.length} label="Contactos del sitio" icon={<Users className="w-6 h-6 text-blue-400" />} color="#3b82f6" />
            <StatCard value={alta} label="Prioridad alta" icon={<Target className="w-6 h-6 text-red-400" />} color="#ef4444" />
            <StatCard value={conConsentimiento} label="Con consentimiento publicitario" icon={<ShieldCheck className="w-6 h-6 text-green-400" />} color="#22c55e" />
            <StatCard value={social.length} label="Leads de redes" icon={<MessageCircle className="w-6 h-6 text-purple-400" />} color="#a855f7" />
          </div>

          <GlassCard className="p-4 mb-6">
            <div className="flex flex-col md:flex-row md:items-center gap-4">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input type="text" placeholder="Buscar por nombre, empresa o correo" aria-label="Buscar leads" value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-green-500/50" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(["todos", "alta", "media", "baja"] as const).map((f) => (
                  <button key={f} onClick={() => setFiltro(f)} aria-pressed={filtro === f}
                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${filtro === f ? "bg-green-500 text-white" : "bg-white/5 text-gray-400 hover:bg-white/10"}`}>
                    {f === "todos" ? "Todos" : `Prioridad ${f}`}
                  </button>
                ))}
                <label className="flex items-center gap-2 text-sm text-gray-400 ml-2">
                  <input type="checkbox" checked={conPruebas} onChange={(e) => setConPruebas(e.target.checked)} />
                  Mostrar leads de prueba
                </label>
              </div>
            </div>
            <p className="text-xs text-gray-500 mt-3">
              {reales} reales · {web.length - reales} de prueba. Prioridad: demo o prueba gratis = alta; beta o contacto con empresa = media; resto = baja.
            </p>
          </GlassCard>

          {web.length === 0 && social.length === 0 ? (
            <div className="text-center py-16">
              <Users className="w-12 h-12 text-gray-600 mx-auto mb-4" />
              <p className="text-gray-400 text-lg font-semibold">Todavía no hay leads</p>
              <p className="text-gray-600 text-sm mt-2">Aparecen aquí en cuanto alguien envía el formulario del sitio o escribe en tus redes.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibles.map((l) => (
                <button key={l.contact_id} onClick={() => abrirFicha(l.contact_id)} className="w-full text-left" data-testid="lead-web">
                  <GlassCard className="p-4 md:p-5 hover:border-green-500/40">
                    <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-6">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <h3 className="font-bold text-white truncate">{l.name || l.email}</h3>
                          <span className={`text-xs px-2 py-0.5 rounded-full border ${PRIORIDAD[l.priority]}`}>Prioridad {l.priority}</span>
                          {l.synthetic && <span className="text-xs px-2 py-0.5 rounded-full border border-gray-500/40 text-gray-400">Prueba</span>}
                          <span className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-gray-300">{l.line} · {l.form_kind}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-400">
                          {l.company && <span className="flex items-center gap-1"><Building className="w-4 h-4" /> {l.company}</span>}
                          <span className="flex items-center gap-1"><Mail className="w-4 h-4" /> {l.email}</span>
                          {l.phone && <span className="flex items-center gap-1"><Phone className="w-4 h-4" /> {l.phone}</span>}
                        </div>
                      </div>
                      <div className="text-sm text-gray-400 md:text-right">
                        <div className="flex items-center gap-1 md:justify-end"><Globe className="w-4 h-4" /> {l.attribution?.utm_source || "directo"}{l.attribution?.utm_campaign ? ` · ${l.attribution.utm_campaign}` : ""}</div>
                        <div>{l.requests} solicitud(es) · {fecha(l.last_received_at)}</div>
                        <div>Publicidad: {CONSENT[l.consent?.advertising] ?? "sin dato"}</div>
                      </div>
                    </div>
                  </GlassCard>
                </button>
              ))}

              {social.length > 0 && (
                <>
                  <h2 className="text-lg font-semibold text-white pt-6">Leads de redes sociales</h2>
                  {social.map((s) => (
                    <div key={s.id} data-testid="lead-social"><GlassCard className="p-4">
                      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-300">
                        <MessageCircle className="w-4 h-4" /> <strong className="text-white">{s.username || "—"}</strong>
                        <span className="text-gray-500">{s.platform}</span>
                        {s.stage && <span className="text-xs px-2 py-0.5 rounded-full bg-white/5">{s.stage}</span>}
                        <span className="text-gray-500 ml-auto">{fecha(s.created_at)}</span>
                      </div>
                      <p className="text-gray-400 text-sm mt-2">{s.text}</p>
                    </GlassCard></div>
                  ))}
                </>
              )}
            </div>
          )}
        </>
      )}

      {fichaError && <p className="text-red-400 text-sm mt-4" role="alert">{fichaError}</p>}

      {ficha && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 p-0 md:p-6" role="dialog"
          aria-modal="true" aria-label="Ficha del lead" onClick={() => setFicha(null)}>
          <div className="w-full md:max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-2xl md:rounded-2xl bg-slate-900 border border-white/10 p-6"
            onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-xl font-bold text-white">{ficha.name || ficha.email}</h2>
                <p className="text-gray-400 text-sm">{[ficha.company, ficha.email, ficha.phone].filter(Boolean).join(" · ")}</p>
              </div>
              <button onClick={() => setFicha(null)} aria-label="Cerrar" className="p-2 rounded-lg hover:bg-white/10"><X className="w-5 h-5 text-gray-300" /></button>
            </div>
            <h3 className="text-sm font-semibold text-gray-300 mb-2">Solicitudes ({ficha.requests.length})</h3>
            <div className="space-y-3 mb-6">
              {ficha.requests.map((r) => (
                <div key={String(r.lead_id)} className="rounded-xl bg-white/5 p-4 text-sm text-gray-300">
                  <div className="flex flex-wrap gap-2 mb-2">
                    <span>{String(r.line)} · {String(r.form_kind)}</span>
                    <span className="text-gray-500">{fecha(String(r.received_at ?? ""))}</span>
                    {r.synthetic ? <span className="text-gray-500">(prueba)</span> : null}
                  </div>
                  {r.message ? <p className="text-gray-200 whitespace-pre-wrap mb-2">{String(r.message)}</p> : null}
                  <div className="text-gray-500">
                    Consentimiento: publicidad {CONSENT[String(r.consent_advertising)] ?? "sin dato"}, analítica {CONSENT[String(r.consent_analytics)] ?? "sin dato"}
                  </div>
                </div>
              ))}
            </div>
            <h3 className="text-sm font-semibold text-gray-300 mb-2">Conversiones registradas ({ficha.conversions.length})</h3>
            <ul className="text-sm text-gray-400 list-disc pl-5">
              {ficha.conversions.map((c, i) => (
                <li key={i}>{String(c.action)} · {String(c.utm_campaign ?? "sin campaña")} · {fecha(String(c.occurred_at ?? ""))}</li>
              ))}
            </ul>
            <SeguimientoLead contactId={ficha.contact_id} headers={() => cabeceras(tenantId.trim())} />
          </div>
        </div>
      )}
    </div>
  );
}
