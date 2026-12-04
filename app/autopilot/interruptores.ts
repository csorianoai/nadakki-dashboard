import { resolveBackendUrl } from "@/lib/config/backend-url";
import { tokenStorage } from "@/lib/auth/token-storage";

const BACKEND_URL = resolveBackendUrl().replace(/\/$/, "");

export interface InterruptoresEfectivos {
  scheduler: boolean;
  autopilot: boolean;
}

/**
 * Lee GET /api/v1/marketing/interruptores (tenant y rol salen del token) y devuelve si el programador y el
 * autopiloto están efectivamente permitidos. Sin poder verificar => null (el llamador debe cerrar).
 */
export async function fetchInterruptoresEfectivos(): Promise<InterruptoresEfectivos | null> {
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    const jwt = tokenStorage.getAccessToken();
    if (jwt) headers["Authorization"] = `Bearer ${jwt}`;
    const res = await fetch(`${BACKEND_URL}/api/v1/marketing/interruptores`, { headers, cache: "no-store" });
    if (!res.ok) return null;
    const d = (await res.json()) as { canales?: Array<{ canal: string; permitido: boolean }> };
    const permitido = (c: string) => d.canales?.find((x) => x.canal === c)?.permitido === true;
    return { scheduler: permitido("scheduler"), autopilot: permitido("autopilot") };
  } catch {
    return null;
  }
}
