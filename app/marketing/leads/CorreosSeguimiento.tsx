"use client";
/**
 * Borradores de correo del seguimiento (D04 parte 2/2, backend M05 parte 2/2 · N02).
 * Fuente: `correos` de GET /api/v1/marketing/crm/leads/{contact_id}/seguimiento y
 * POST .../seguimiento/correo/{run_id}/aprobar. Nada se envia sin que una persona pulse "Aprobar y enviar";
 * el backend decide si es envio real o vista previa y la pantalla muestra exactamente lo que devolvio.
 */
import { useState } from "react";

export interface Correo {
  run_id: string;
  status: string;
  subject: string | null;
  created_at: string | null;
}

export interface ResultadoCorreo {
  run_id: string;
  status: string;
  dry_run: boolean;
  subject: string | null;
  message_id: string | null;
}

const ETIQUETA: Record<string, string> = {
  pending_approval: "Pendiente de aprobación",
  sent: "Enviado (envío real)",
  preview: "Vista previa: no se envió (QA/sandbox)",
  failed: "Falló el envío",
};

const MOTIVOS: Record<string, string> = {
  approver_role_required: "Solo un administrador de marketing puede aprobar el envío.",
  no_pendiente: "Ese correo ya no está pendiente de aprobación.",
  sin_correo: "El lead no tiene correo registrado.",
  correo_not_found: "El borrador ya no existe.",
  lead_not_found: "El lead ya no existe.",
};

export default function CorreosSeguimiento({
  url,
  correos,
  headers,
  alAprobar,
}: {
  url: string;
  correos: Correo[];
  headers: () => Record<string, string>;
  alAprobar: (vista: unknown, correo: ResultadoCorreo) => void;
}) {
  const [enviando, setEnviando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ultimo, setUltimo] = useState<ResultadoCorreo | null>(null);

  const aprobar = async (runId: string) => {
    setEnviando(runId);
    setError(null);
    try {
      const r = await fetch(`${url}/correo/${encodeURIComponent(runId)}/aprobar`, { method: "POST", headers: headers() });
      const cuerpo = await r.json().catch(() => ({}));
      if (!r.ok) {
        const d = typeof cuerpo?.detail === "string" ? cuerpo.detail : "";
        setError(MOTIVOS[d] ?? `No se pudo aprobar el correo (HTTP ${r.status}).`);
        return;
      }
      setUltimo(cuerpo.correo ?? null);
      alAprobar(cuerpo, cuerpo.correo);
    } catch {
      setError("No se pudo aprobar el correo.");
    } finally {
      setEnviando(null);
    }
  };

  return (
    <div data-testid="correos-seguimiento" className="mt-5">
      <h4 className="text-xs font-semibold text-gray-400 mb-2">Correos de seguimiento ({correos.length})</h4>
      {error && <p role="alert" className="text-red-400 text-sm mb-2">{error}</p>}
      {ultimo && (
        <p data-testid="correo-resultado" className="text-sm text-gray-200 mb-2">
          {ETIQUETA[ultimo.status] ?? ultimo.status}
          {ultimo.message_id && <span className="text-gray-500"> · id {ultimo.message_id}</span>}
        </p>
      )}
      {correos.length === 0 ? (
        <p className="text-gray-500 text-sm">No hay borradores de correo para este lead.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {correos.map((c) => (
            <li key={c.run_id} data-testid="correo-fila" className="rounded-lg bg-white/5 p-3 flex flex-wrap items-center gap-3">
              <span className="text-gray-200 flex-1">{c.subject ?? "(sin asunto)"}</span>
              <span className="text-xs text-gray-400">{ETIQUETA[c.status] ?? c.status}</span>
              {c.status === "pending_approval" && (
                <button
                  onClick={() => aprobar(c.run_id)}
                  disabled={enviando !== null}
                  className="px-3 py-1.5 rounded-lg bg-green-500 text-white text-xs font-medium disabled:opacity-40"
                >
                  Aprobar y enviar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
