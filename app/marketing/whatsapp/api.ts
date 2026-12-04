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
    throw Object.assign(new Error(motivo ? `${motivo} (HTTP ${res.status})` : `HTTP ${res.status}`),
      { httpStatus: res.status, reason: motivo });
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

/** Motivos de 403 en POST /cola/{id}/aprobar (whatsapp_consent.py / whatsapp_cola.py). Solo user_not_marketing_approver es de permisos. */
export const MOTIVOS_BLOQUEO: Record<string, string> = {
  user_not_marketing_approver: "No tienes permiso para aprobar envíos. Pide a un aprobador del tenant que lo haga.",
  invalid_identifier: "Bloqueado: el número del contacto no es válido. No se envió nada.",
  suppressed: "Bloqueado: el contacto está en la lista de supresión. No se envió nada.",
  consent_missing: "Bloqueado: el contacto no tiene consentimiento registrado (sin consentimiento). No se envió nada.",
  consent_revoked: "Bloqueado: el contacto revocó su consentimiento. No se envió nada.",
  suppression_pepper_missing: "No se pudo verificar la lista de supresión (configuración del servidor incompleta). No se envió nada.",
  consent_unavailable: "No se pudo verificar el consentimiento del contacto (servicio no disponible). No se envió nada.",
};
export const BLOQUEO_GENERICO = "Bloqueado por el servidor antes de enviar. No se envió nada.";
