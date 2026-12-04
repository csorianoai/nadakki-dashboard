/** WA-3 · llamadas al backend de WhatsApp (#3151/#3157) con el tenant activo. Nunca envía nada por sí sola. */
import { apiFetch } from "@/lib/api/fetch-client";

export async function waApi<T = unknown>(tenantId: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(`/api/v1/whatsapp${path}`, {
    ...init,
    headers: { Accept: "application/json", "Content-Type": "application/json", "X-Tenant-ID": tenantId.trim(),
               ...(init.headers as Record<string, string> | undefined) },
  });
  const json = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const d = (json as { detail?: unknown } | null)?.detail;
    const motivo = typeof d === "string" ? d : (d as { reason?: string; error?: string } | undefined)?.reason
      ?? (d as { error?: string } | undefined)?.error;
    throw Object.assign(new Error(motivo ? `${motivo} (HTTP ${res.status})` : `HTTP ${res.status}`), { httpStatus: res.status });
  }
  return json as T;
}

export type ItemCola = {
  id: string; direction: "in" | "out"; contact_id: string | null; kind: string; body: string | null;
  template_name: string | null; status: string; needs_human: boolean; escalation_reason: string | null; created_at: string;
};
export type Plantilla = { name: string; language: string; category: string; meta_status: string; param_count: number };
export type Historial = {
  contact_id: string; consentimiento: "granted" | "revoked" | "sin_registro" | string;
  mensajes: Array<{ id: string; direction: string; kind: string; body: string | null; template_name: string | null;
                    status: string; approved_by: string | null; created_at: string }>;
};

export const MOTIVOS: Record<string, string> = {
  contacto_desconocido: "Número que no está en el CRM",
  pide_persona: "Pide hablar con una persona",
  sin_respuesta_sugerida: "Sin respuesta sugerida",
  consentimiento_revocado: "El contacto revocó su consentimiento",
};

export const CONSENTIMIENTO: Record<string, string> = {
  granted: "Consintió recibir WhatsApp",
  revoked: "Revocó su consentimiento",
  sin_registro: "Sin consentimiento registrado: no se le puede escribir",
};
