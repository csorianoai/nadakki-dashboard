"use client";
/** WA-3 · Historial de WhatsApp de un contacto del CRM, su consentimiento y la revocación (motivo obligatorio). */
import { useState } from "react";
import GlassCard from "@/components/ui/GlassCard";
import { CONSENTIMIENTO, Historial, waApi } from "./api";

export default function HistorialContacto({ tenantId }: { tenantId: string }) {
  const [contacto, setContacto] = useState("");
  const [h, setH] = useState<Historial | null>(null);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const buscar = async () => {
    setError(null); setAviso(null);
    try { setH(await waApi<Historial>(tenantId, `/contactos/${encodeURIComponent(contacto.trim())}/historial`)); }
    catch (e) { setError((e as Error).message); setH(null); }
  };

  const revocar = async () => {
    if (!h || h.contact_id !== contacto.trim() || h.consentimiento !== "granted" || motivo.trim().length < 3) return;
    setError(null);
    try {
      const r = await waApi<{ borradores_rechazados: number }>(tenantId,
        `/contactos/${encodeURIComponent(h.contact_id)}/consentimiento/revocar`, { method: "POST", body: JSON.stringify({ motivo }) });
      setMotivo("");
      await buscar();
      setAviso(`Consentimiento revocado. Borradores rechazados: ${r.borradores_rechazados}.`);
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div data-testid="wa-historial"><GlassCard className="p-6 mb-6">
      <h2 className="text-lg font-semibold text-white mt-0">Historial por contacto</h2>
      <div className="flex gap-2">
        <input aria-label="ID del contacto" placeholder="mc_…" value={contacto} onChange={(e) => { setContacto(e.target.value); setH(null); setMotivo(""); setAviso(null); }}
               className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white" />
        <button type="button" onClick={() => void buscar()} disabled={!contacto.trim()}
                className="rounded-lg bg-white/10 px-3 py-2 text-sm text-white disabled:opacity-50">Ver historial</button>
      </div>
      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}
      {aviso && <p className="text-sm text-emerald-300" role="status">{aviso}</p>}
      {h && h.contact_id === contacto.trim() && (
        <div className="mt-4">
          <p className="text-sm text-white"><strong>{CONSENTIMIENTO[h.consentimiento] ?? h.consentimiento}</strong></p>
          {h.mensajes.length === 0 ? <p className="text-sm text-gray-500">Sin mensajes.</p> : (
            <ul className="list-none p-0 space-y-2">
              {h.mensajes.map((m) => (
                <li key={m.id} className="text-sm text-gray-200">
                  {m.direction === "in" ? "Recibido" : "Saliente"} · {m.status} · {new Date(m.created_at).toLocaleString("es-DO")}
                  {m.body ? ` — ${m.body}` : m.template_name ? ` — plantilla ${m.template_name}` : ""}
                </li>
              ))}
            </ul>
          )}
          {h.consentimiento === "granted" && (
            <div className="flex gap-2 mt-3">
              <input aria-label="Motivo de la revocación" placeholder="Motivo (obligatorio)" value={motivo}
                     onChange={(e) => setMotivo(e.target.value)} className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white" />
              <button type="button" onClick={() => void revocar()} disabled={motivo.trim().length < 3}
                      className="rounded-lg bg-red-700 px-3 py-2 text-sm text-white disabled:opacity-50">Revocar consentimiento</button>
            </div>
          )}
        </div>
      )}
    </GlassCard></div>
  );
}
