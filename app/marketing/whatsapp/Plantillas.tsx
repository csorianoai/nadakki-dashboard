"use client";
/** WA-3 · Plantillas registradas y su estado en Meta. Solo una plantilla "approved" se puede usar para escribir primero. */
import { useCallback, useEffect, useState } from "react";
import GlassCard from "@/components/ui/GlassCard";
import { Plantilla, waApi } from "./api";

const ESTADO: Record<string, string> = { approved: "Aprobada por Meta", pending: "En revisión en Meta", rejected: "Rechazada por Meta",
                                         paused: "Pausada", disabled: "Desactivada" };

export default function Plantillas({ tenantId }: { tenantId: string }) {
  const [lista, setLista] = useState<Plantilla[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState({ nombre: "", idioma: "es", categoria: "marketing", estado_meta: "pending", parametros: 0 });

  const cargar = useCallback(async () => {
    try {
      setLista((await waApi<{ plantillas: Plantilla[] }>(tenantId, "/plantillas")).plantillas ?? []);
    } catch (e) { setError((e as Error).message); }
  }, [tenantId]);
  useEffect(() => { void cargar(); }, [cargar]);

  const registrar = async () => {
    setError(null);
    try {
      await waApi(tenantId, "/plantillas", { method: "POST", body: JSON.stringify(f) });
      setF({ ...f, nombre: "" });
      await cargar();
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div data-testid="wa-plantillas"><GlassCard className="p-6 mb-6">
      <h2 className="text-lg font-semibold text-white mt-0">Plantillas</h2>
      <p className="text-sm text-gray-400">Créalas y apruébalas en Meta (WhatsApp Manager) y regístralas aquí con el mismo nombre e idioma.</p>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {lista.length === 0 ? <p className="text-sm text-gray-500">Aún no hay plantillas registradas.</p> : (
        <ul className="list-none p-0 space-y-2">
          {lista.map((p) => (
            <li key={`${p.name}-${p.language}`} className="text-sm text-white">
              <code>{p.name}</code> · {p.language} · {p.category} · <strong>{ESTADO[p.meta_status] ?? p.meta_status}</strong>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-2 mt-4">
        <input aria-label="Nombre de la plantilla" placeholder="invitacion_legal" value={f.nombre}
               onChange={(e) => setF({ ...f, nombre: e.target.value })} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white" />
        <input aria-label="Idioma" value={f.idioma} onChange={(e) => setF({ ...f, idioma: e.target.value })}
               className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white" />
        <select aria-label="Categoría" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white">
          <option value="marketing">marketing</option><option value="utility">utility</option><option value="authentication">authentication</option>
        </select>
        <select aria-label="Estado en Meta" value={f.estado_meta} onChange={(e) => setF({ ...f, estado_meta: e.target.value })}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white">
          {Object.entries(ESTADO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button type="button" onClick={() => void registrar()} disabled={!f.nombre}
                className="rounded-lg bg-emerald-600 px-3 py-2 text-sm text-white disabled:opacity-50">Registrar plantilla</button>
      </div>
    </GlassCard></div>
  );
}
