"use client";

/**
 * D05 · Analítica medida: consume GET /api/v1/marketing/analytics/dashboard (M07B) y GET /budget/summary (M06).
 * Cada cifra muestra su origen (Real / Manual / Simulado) y nunca hay un número sin origen: sin origen = "No disponible".
 * El formulario solo REGISTRA lo que la persona copió del Administrador de anuncios de Meta; no gasta ni publica nada.
 */
import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/ui/GlassCard";
import { tokenStorage } from "@/lib/auth/token-storage";

type Gasto = { channel: string; origin: string; currency: string | null; spend: number; impressions?: number; clicks?: number };
type Cpl = { channel: string; origin: string | null; currency: string | null; spend: number | null; leads: number; cpl: number | string; reason?: string };
type Dashboard = {
  period?: { desde: string; hasta: string };
  leads?: { total: number; sinteticos_excluidos?: number; por_canal_dia?: Array<{ channel: string; date: string; leads: number }> };
  gasto?: Gasto[];
  simulado?: Gasto[];
  cpl?: Cpl[];
};
type Proveedor = {
  tope: number; currency: string | null; comprometido: number; gastado: number; disponible: number;
  origen?: { plan: number; reserva: number; manual: number; live: number };
};
type Budget = { proveedores?: Record<string, Proveedor> };

const ORIGEN: Record<string, string> = { live: "Real", manual: "Manual", simulated: "Simulado" };
const etiqueta = (o: string | null | undefined) => (o && ORIGEN[o]) || null;
const dinero = (n: number, c: string | null) => `${n.toFixed(2)} ${c ?? "(moneda no declarada)"}`;

function auth(): Record<string, string> {
  const jwt = tokenStorage.getAccessToken();
  return jwt ? { Authorization: `Bearer ${jwt}` } : {};
}

function Origen({ o }: { o: string }) {
  return <span className="ml-2 rounded bg-white/10 px-2 py-0.5 text-xs text-gray-200">{o}</span>;
}

const VACIO = { fecha: "", campana: "", gasto: "", moneda: "", impresiones: "", clics: "", leads: "", conversiones: "" };

export default function MedidoPanel() {
  const [dash, setDash] = useState<Dashboard | null>(null);
  const [budget, setBudget] = useState<Budget | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState(VACIO);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const h = { Accept: "application/json", ...auth() };
      const [d, b] = await Promise.all([
        fetch("/api/v1/marketing/analytics/dashboard", { headers: h }),
        fetch("/api/v1/marketing/budget/summary", { headers: h }),
      ]);
      if (!d.ok || !b.ok) throw new Error(`HTTP ${!d.ok ? d.status : b.status}`);
      setDash((await d.json()) as Dashboard);
      setBudget((await b.json()) as Budget);
      setError(null);
    } catch (e) {
      setDash(null);
      setBudget(null);
      setError(`No se pudo leer la medición (${(e as Error).message}).`);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const set = (k: keyof typeof VACIO) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const registrar = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const gasto = Number(f.gasto || 0);
    const moneda = f.moneda.trim().toUpperCase();
    if (!f.fecha || !f.campana.trim()) return setMsg({ ok: false, text: "Indica la fecha y la campaña." });
    if (!Number.isFinite(gasto) || gasto < 0) return setMsg({ ok: false, text: "El gasto no es válido." });
    if (gasto > 0 && moneda.length !== 3) return setMsg({ ok: false, text: "Indica la moneda (3 letras, ej. USD) cuando hay gasto." });
    const n = (v: string) => Number(v || 0);
    const row = { entity_id: f.campana.trim(), metric_date: f.fecha, spend: gasto, impressions: n(f.impresiones), clicks: n(f.clics),
      leads: n(f.leads), conversions: n(f.conversiones) };
    setEnviando(true);
    try {
      const r = await fetch("/api/v1/marketing/analytics/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...auth() },
        body: JSON.stringify({ rows: [row], currency: moneda || null }),
      });
      if (!r.ok) {
        const j = (await r.json().catch(() => ({}))) as { detail?: unknown };
        return setMsg({ ok: false, text: `No se registró (HTTP ${r.status}${typeof j.detail === "string" ? `: ${j.detail}` : ""}).` });
      }
      setMsg({ ok: true, text: "Registrado como manual. No se gastó ni publicó nada." });
      setF(VACIO);
      await cargar();
    } catch (err) {
      setMsg({ ok: false, text: `No se registró (${(err as Error).message}).` });
    } finally {
      setEnviando(false);
    }
  };

  const campo = (k: keyof typeof VACIO, label: string, type = "text") => (
    <label className="flex flex-col gap-1 text-sm text-gray-300">
      {label}
      <input type={type} value={f[k]} onChange={set(k)} className="px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white" />
    </label>
  );

  return (
    <section className="mb-8" aria-label="Medición de Marketing">
      <h2 className="text-xl font-bold text-white mb-1">Medición de Marketing</h2>
      <p className="text-sm text-gray-400 mb-4">
        Cada cifra indica su origen: Real (sincronizada o del formulario del sitio), Manual (copiada por una persona) o Simulado.
        {dash?.period ? ` Período ${dash.period.desde} a ${dash.period.hasta}.` : ""}
      </p>
      {error ? <GlassCard className="p-4 mb-4 text-amber-100/90 text-sm">{error}</GlassCard> : null}

      {dash ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <div data-testid="medido-leads">
<GlassCard className="p-6">
            <h3 className="text-lg font-bold text-white mb-3 m-0">Leads por canal y día<Origen o="Real" /></h3>
            <p className="text-sm text-gray-400 m-0 mb-2">
              Total {dash.leads?.total ?? 0}; leads de prueba excluidos: {dash.leads?.sinteticos_excluidos ?? 0}.
            </p>
            {(dash.leads?.por_canal_dia ?? []).length === 0 ? (
              <p className="text-gray-500 text-sm m-0">Sin leads en el período.</p>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {(dash.leads?.por_canal_dia ?? []).map((r) => (
                    <tr key={`${r.channel}-${r.date}`} className="border-b border-white/5 text-gray-300">
                      <td className="p-2">{r.date}</td>
                      <td className="p-2">{r.channel}</td>
                      <td className="p-2 text-right">{r.leads}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </GlassCard>
</div>

          <div data-testid="medido-gasto">
<GlassCard className="p-6">
            <h3 className="text-lg font-bold text-white mb-3 m-0">Gasto</h3>
            {(dash.gasto ?? []).length === 0 ? (
              <p className="text-gray-500 text-sm m-0">No disponible: no hay gasto real ni manual en el período.</p>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {(dash.gasto ?? []).map((g) => (
                    <tr key={`${g.channel}-${g.origin}-${g.currency}`} className="border-b border-white/5 text-gray-300">
                      <td className="p-2">{g.channel}</td>
                      <td className="p-2 text-right">{dinero(g.spend, g.currency)}</td>
                      <td className="p-2">{etiqueta(g.origin) ?? "Origen desconocido"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </GlassCard>
</div>

          <div data-testid="medido-cpl">
<GlassCard className="p-6">
            <h3 className="text-lg font-bold text-white mb-3 m-0">Costo por lead (CPL)</h3>
            <table className="w-full text-sm">
              <tbody>
                {(dash.cpl ?? []).map((c) => {
                  const o = etiqueta(c.origin);
                  const valor = typeof c.cpl === "number" && o && c.currency ? `${c.cpl.toFixed(2)} ${c.currency}` : null;
                  return (
                    <tr key={`${c.channel}-${c.origin}-${c.currency}`} className="border-b border-white/5 text-gray-300">
                      <td className="p-2">{c.channel}</td>
                      <td className="p-2 text-right">{valor ?? `No disponible${c.reason ? ` (${c.reason.replace(/_/g, " ")})` : ""}`}</td>
                      <td className="p-2">{valor ? o : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </GlassCard>
</div>

          <div data-testid="medido-simulado">
<GlassCard className="p-6">
            <h3 className="text-lg font-bold text-white mb-3 m-0">Datos simulados (no son resultados reales)</h3>
            {(dash.simulado ?? []).length === 0 ? (
              <p className="text-gray-500 text-sm m-0">Sin datos simulados.</p>
            ) : (
              <table className="w-full text-sm">
                <tbody>
                  {(dash.simulado ?? []).map((g) => (
                    <tr key={`${g.channel}-${g.currency}`} className="border-b border-white/5 text-gray-300">
                      <td className="p-2">{g.channel}</td>
                      <td className="p-2 text-right">{dinero(g.spend, g.currency)}</td>
                      <td className="p-2">Simulado</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </GlassCard>
</div>
        </div>
      ) : null}

      {budget?.proveedores ? (
        <div data-testid="medido-tope">
<GlassCard className="p-6 mb-6">
          <h3 className="text-lg font-bold text-white mb-3 m-0">Tope de presupuesto vigente</h3>
          <ul className="m-0 p-0 list-none space-y-2 text-sm text-gray-300">
            {Object.entries(budget.proveedores).map(([nombre, p]) => (
              <li key={nombre}>
                <strong className="text-white">{nombre}</strong>:{" "}
                {p.tope > 0 && p.currency
                  ? `tope ${dinero(p.tope, p.currency)} (configurado) · comprometido ${dinero(p.comprometido, p.currency)} ${
                      p.origen ? `(mayor por campaña entre reserva y gasto: Reserva ${dinero(p.origen.reserva, p.currency)} · Gasto Manual ${dinero(p.origen.manual, p.currency)} + Real ${dinero(p.origen.live, p.currency)}) · plan ${dinero(p.origen.plan, p.currency)} (informativo, no compromete)` : "(origen no disponible)"
                    } · gastado ${dinero(p.gastado, p.currency)} ${
                      p.origen ? `(Manual ${dinero(p.origen.manual, p.currency)} + Real ${dinero(p.origen.live, p.currency)})` : "(origen no disponible)"
                    } · disponible ${dinero(p.disponible, p.currency)} (derivado)`
                  : "Sin tope: no se puede gastar hasta que un administrador lo configure."}
              </li>
            ))}
          </ul>
        </GlassCard>
</div>
      ) : null}

      <GlassCard className="p-6">
        <h3 className="text-lg font-bold text-white mb-1 m-0">Registrar gasto y resultados de Meta Ads (manual)</h3>
        <p className="text-sm text-gray-400 mt-0 mb-4">
          Copia los números del Administrador de anuncios. Se guardan con origen Manual; esto no crea anuncios ni gasta presupuesto.
        </p>
        <form onSubmit={registrar} className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {campo("fecha", "Fecha", "date")}
          {campo("campana", "Campaña")}
          {campo("gasto", "Gasto", "number")}
          {campo("moneda", "Moneda")}
          {campo("impresiones", "Impresiones", "number")}
          {campo("clics", "Clics", "number")}
          {campo("leads", "Leads", "number")}
          {campo("conversiones", "Conversiones", "number")}
          <div className="col-span-2 md:col-span-4 flex items-center gap-4">
            <button type="submit" disabled={enviando} className="px-4 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-white disabled:opacity-50">
              Registrar gasto manual
            </button>
            {msg ? <span role="status" className={`text-sm ${msg.ok ? "text-emerald-400" : "text-amber-300"}`}>{msg.text}</span> : null}
          </div>
        </form>
      </GlassCard>
    </section>
  );
}
