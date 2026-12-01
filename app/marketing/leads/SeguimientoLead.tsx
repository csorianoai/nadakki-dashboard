"use client";
/**
 * Seguimiento del lead (D04 / M05): estado, responsable, nota e historial.
 * Fuente: GET/POST /api/v1/marketing/crm/leads/{contact_id}/seguimiento. El historial es solo de insercion:
 * cada cambio agrega una fila y la ultima es el estado vigente. No se inventa ningun dato.
 */
import { useCallback, useEffect, useState } from "react";
import CorreosSeguimiento, { type Correo } from "./CorreosSeguimiento";

const ESTADOS = ["nuevo", "contactado", "calificado", "descartado", "ganado"] as const;

interface Fila {
  id: string;
  status: string;
  owner_user_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string | null;
}
interface Vista { estado: Fila | null; historial: Fila[]; correos: Correo[] }

const MOTIVOS: Record<string, string> = {
  sin_cambios: "No hay nada que guardar.",
  estado_invalido: "Ese estado no es válido.",
  nota_demasiado_larga: "La nota es demasiado larga (máximo 1000 caracteres).",
  responsable_no_es_miembro: "Esa persona no es miembro activo de tu equipo.",
  lead_not_found: "El lead ya no existe.",
};

function fecha(v: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString("es-DO", { dateStyle: "medium", timeStyle: "short" });
}

export default function SeguimientoLead({ contactId, headers }: { contactId: string; headers: () => Record<string, string> }) {
  const url = `/api/v1/marketing/crm/leads/${encodeURIComponent(contactId)}/seguimiento`;
  const [vista, setVista] = useState<Vista | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [estado, setEstado] = useState("");
  const [responsable, setResponsable] = useState("");
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);

  const refrescar = (v: Vista) =>
    setVista({ estado: v.estado ?? null, historial: Array.isArray(v.historial) ? v.historial : [],
               correos: Array.isArray(v.correos) ? v.correos : [] });
  const aplicar = (v: Vista) => {
    refrescar(v);
    setEstado(v.estado?.status ?? "");
    setResponsable(v.estado?.owner_user_id ?? "");
    setNota("");
  };

  useEffect(() => {
    const ac = new AbortController();
    setVista(null);
    setError(null);
    fetch(url, { headers: headers(), signal: ac.signal })
      .then(async (r) => (r.ok ? aplicar(await r.json()) : setError(`No se pudo cargar el seguimiento (HTTP ${r.status}).`)))
      .catch((e) => { if ((e as Error)?.name !== "AbortError") setError("No se pudo cargar el seguimiento."); });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const vigente = vista?.estado ?? null;
  const cambios: Record<string, string> = {};
  if (vigente && estado && estado !== vigente.status) cambios.estado = estado;
  if (responsable.trim() !== (vigente?.owner_user_id ?? "") && responsable.trim()) cambios.responsable = responsable.trim();
  if (nota.trim()) cambios.nota = nota.trim();
  const hayCambios = Object.keys(cambios).length > 0;

  const guardar = useCallback(async () => {
    setGuardando(true);
    setError(null);
    try {
      const r = await fetch(url, { method: "POST", headers: { ...headers(), "Content-Type": "application/json" }, body: JSON.stringify(cambios) });
      const cuerpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        const d = typeof cuerpo?.detail === "string" ? cuerpo.detail : "";
        setError(MOTIVOS[d] ?? `No se pudo guardar el seguimiento (HTTP ${r.status}).`);
        return;
      }
      aplicar(cuerpo);
    } catch {
      setError("No se pudo guardar el seguimiento.");
    } finally {
      setGuardando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, estado, responsable, nota, vigente]);

  const campo = "w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm";
  return (
    <section data-testid="seguimiento" className="mt-6 border-t border-white/10 pt-4">
      <h3 className="text-sm font-semibold text-gray-300 mb-2">Seguimiento</h3>
      {error && <p role="alert" className="text-red-400 text-sm mb-2">{error}</p>}
      {!vista ? (
        !error && <p className="text-gray-500 text-sm">Cargando seguimiento…</p>
      ) : (
        <>
          <p className="text-sm text-gray-300 mb-3" data-testid="seguimiento-estado">
            Estado: <strong className="text-white">{vigente?.status ?? "sin seguimiento"}</strong>
            {vigente && <> · Responsable: {vigente.owner_user_id ?? "sin asignar"}</>}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
            <label className="text-xs text-gray-400">Estado
              <select className={campo} value={estado} onChange={(e) => setEstado(e.target.value)} disabled={!vigente}>
                {!vigente && <option value="">—</option>}
                {ESTADOS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="text-xs text-gray-400">Responsable (ID de usuario)
              <input className={campo} value={responsable} onChange={(e) => setResponsable(e.target.value)} />
            </label>
            <label className="text-xs text-gray-400 md:col-span-2">Nota
              <textarea className={campo} rows={2} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} />
            </label>
          </div>
          <button onClick={guardar} disabled={!hayCambios || guardando}
            className="px-4 py-2 rounded-lg bg-green-500 text-white text-sm font-medium disabled:opacity-40">
            Guardar seguimiento
          </button>
          <CorreosSeguimiento url={url} correos={vista.correos} headers={headers} alAprobar={(v) => refrescar(v as Vista)} />
          <h4 className="text-xs font-semibold text-gray-400 mt-5 mb-2">Historial ({vista.historial.length})</h4>
          <ul className="space-y-2 text-sm text-gray-400">
            {[...vista.historial].reverse().map((f) => (
              <li key={f.id} data-testid="seguimiento-fila" className="rounded-lg bg-white/5 p-3">
                <div className="flex flex-wrap gap-x-3 text-gray-300">
                  <strong>{f.status}</strong>
                  <span>{fecha(f.created_at)}</span>
                  <span className="text-gray-500">por {f.created_by ?? "—"}</span>
                </div>
                {f.owner_user_id && <div className="text-xs text-gray-500">Responsable: {f.owner_user_id}</div>}
                {f.note && <p className="text-gray-200 whitespace-pre-wrap mt-1">{f.note}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
