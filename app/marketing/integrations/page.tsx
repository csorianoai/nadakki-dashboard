"use client";

/**
 * Integraciones — hub honesto (solo lectura).
 * Estado: GET /api/social/status/{tenant} + GET /api/v1/tenants/{tenant}/config
 * Gestión real: /marketing/social-connections y /admin/config
 */
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Plug,
  Loader2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowRight,
} from "lucide-react";
import NavigationBar from "@/components/ui/NavigationBar";
import GlassCard from "@/components/ui/GlassCard";
import { useTenant } from "@/contexts/TenantContext";
import { fetchSocialStatus } from "@/lib/api/marketing";
import { apiFetch } from "@/lib/api/fetch-client";
import { useEstadoGoogle } from "@/components/google-ads/useEstadoGoogle";
import type { EstadoGoogleAds } from "@/components/google-ads/ConectarGoogleAds";

type ConnState = "connected" | "disconnected" | "error" | "unknown";
type SendgridState = "configured" | "not_configured" | "unknown";

type SocialRow = {
  platform: string;
  connected?: boolean;
  needs_refresh?: boolean;
  [k: string]: unknown;
};

function getPlatformKey(platform: string): string {
  const lower = platform.toLowerCase();
  if (lower === "facebook" || lower === "instagram") return "meta";
  return lower;
}

function normalizePlatformsFromPayload(data: Record<string, unknown> | null): SocialRow[] {
  if (!data || typeof data !== "object") return [];
  const anyData = data as Record<string, unknown>;
  const platformsValue = anyData.platforms;

  if (Array.isArray(platformsValue)) {
    return platformsValue as SocialRow[];
  }
  if (platformsValue && typeof platformsValue === "object") {
    return Object.entries(platformsValue as Record<string, unknown>).map(([platform, info]) => ({
      platform,
      ...(typeof info === "object" && info ? (info as Record<string, unknown>) : {}),
      connected: (info as Record<string, unknown>)?.connected === true,
    }));
  }
  if (Array.isArray(anyData.connections)) {
    return anyData.connections as SocialRow[];
  }
  return Object.entries(anyData)
    .filter(([key]) => key !== "tenant_id")
    .map(([platform, info]) => ({
      platform,
      ...(typeof info === "object" && info ? (info as Record<string, unknown>) : {}),
      connected: (info as Record<string, unknown>)?.connected === true,
    }));
}

function deriveConnState(rows: SocialRow[], key: "meta", statusError: boolean): ConnState {
  if (statusError) return "unknown";
  const map = new Map(rows.map((p) => [getPlatformKey(p.platform), p]));
  const p = map.get(key);
  if (!p) return "unknown";
  if (p.connected && p.needs_refresh) return "error";
  if (p.connected) return "connected";
  return "disconnected";
}

async function fetchSendgridState(tenantId: string): Promise<SendgridState> {
  try {
    const r = await apiFetch(`/api/v1/tenants/${encodeURIComponent(tenantId)}/config`, {
      method: "GET",
      headers: { Accept: "application/json", "X-Tenant-ID": tenantId },
    });
    if (r.status === 404) return "not_configured";
    if (!r.ok) return "unknown";
    const j = (await r.json()) as { data?: { sendgrid_live_enabled?: boolean } };
    const d = j?.data;
    if (d?.sendgrid_live_enabled === true) return "configured";
    if (d?.sendgrid_live_enabled === false) return "not_configured";
    return "unknown";
  } catch {
    return "unknown";
  }
}

function StateBadge({ label, variant }: { label: string; variant: "ok" | "off" | "warn" | "muted" }) {
  const cls =
    variant === "ok"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : variant === "off"
        ? "bg-white/10 text-gray-400 border-white/15"
        : variant === "warn"
          ? "bg-amber-500/15 text-amber-200 border-amber-500/35"
          : "bg-white/5 text-gray-500 border-white/10";
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border ${cls}`}>
      {variant === "ok" ? <CheckCircle2 className="w-3 h-3" /> : null}
      {variant === "off" ? <XCircle className="w-3 h-3" /> : null}
      {variant === "warn" ? <AlertCircle className="w-3 h-3" /> : null}
      {variant === "muted" ? <HelpCircle className="w-3 h-3" /> : null}
      {label}
    </span>
  );
}

/** Google usa la tabla de ConectarGoogleAds (connection_status); el resto conserva sus etiquetas. */
function googleConnState(e: EstadoGoogleAds | "loading"): ConnState {
  return e === "connected" ? "connected" : e === "expired" ? "error" : e === "not_connected" ? "disconnected" : "unknown";
}

function connBadge(state: ConnState, google = false) {
  switch (state) {
    case "connected":
      return <StateBadge variant="ok" label={google ? "Conectado" : "Listo · conectado"} />;
    case "disconnected":
      return <StateBadge variant="off" label={google ? "No conectado" : "Desconectado"} />;
    case "error":
      return <StateBadge variant="warn" label={google ? "La conexión venció" : "Requiere atención"} />;
    default:
      return <StateBadge variant="muted" label={google ? "No pudimos comprobar la conexión" : "Desconocido"} />;
  }
}

function sendgridBadge(state: SendgridState) {
  switch (state) {
    case "configured":
      return <StateBadge variant="ok" label="Listo · configurado" />;
    case "not_configured":
      return <StateBadge variant="off" label="No configurado" />;
    default:
      return <StateBadge variant="muted" label="Desconocido" />;
  }
}

function SocialIntegrationCard({
  title,
  description,
  anchor,
  state,
  google = false,
}: {
  title: string;
  description: string;
  anchor: string;
  state: ConnState;
  google?: boolean;
}) {
  const manageBase = "/marketing/social-connections";
  const manageHref = `${manageBase}#${anchor}`;

  const ready = state === "connected";
  const degraded = state === "error";
  const disconnected = state === "disconnected";
  const unknown = state === "unknown";

  return (
    <GlassCard
      className={`p-5 border-white/10 ${ready ? "ring-1 ring-emerald-500/25 border-emerald-500/20" : ""}`}
    >
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <h3 className="text-white font-semibold m-0">{title}</h3>
          <p className="text-sm text-gray-500 m-0 mt-1">{description}</p>
        </div>
        {connBadge(state, google)}
      </div>

      {ready ? (
        <p className="text-sm text-emerald-400/90 m-0 mt-3">
          No necesitas volver a autorizar mientras el estado siga en verde. Usa conexiones sociales si quieres comprobar
          detalles.
        </p>
      ) : null}
      {degraded ? (
        <p className="text-sm text-amber-200/85 m-0 mt-3">
          {google
            ? "La conexión venció. Abre conexiones sociales y usa \"Reconectar Google Ads\"."
            : <>El token o la sesión pueden necesitar revisión. Abre conexiones sociales y usa &quot;Revisar conexión&quot; para el
          flujo OAuth real (sin pasos automáticos).</>}
        </p>
      ) : null}
      {(unknown || degraded) && !ready ? (
        <p className="text-sm text-gray-500 m-0 mt-2">
          Tenant actual: revisa la selección arriba si el estado no cuadra.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2 items-center">
        {ready ? (
          <Link
            href={manageHref}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500/90 hover:bg-emerald-500 text-white text-sm font-medium"
          >
            Administrar
            <ArrowRight className="w-4 h-4" />
          </Link>
        ) : degraded ? (
          <Link
            href={manageHref}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-500/40 text-amber-100 text-sm font-medium"
          >
            {google ? "Reconectar Google Ads" : "Revisar conexión"}
            <ArrowRight className="w-4 h-4" />
          </Link>
        ) : disconnected ? (
          <>
            <Link
              href={manageHref}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-500 hover:bg-blue-600 text-white text-sm font-medium"
            >
              {google ? "Conectar Google Ads" : "Conectar"}
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href={manageHref}
              className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-gray-300"
            >
              Ver página de conexiones
            </Link>
          </>
        ) : (
          <Link
            href={manageHref}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-sm text-gray-200"
          >
            Ver conexiones sociales
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>
    </GlassCard>
  );
}

export default function IntegrationsPage() {
  const { tenantId } = useTenant();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [socialErr, setSocialErr] = useState<string | null>(null);
  const [metaState, setMetaState] = useState<ConnState>("unknown");
  const [recarga, setRecarga] = useState(0);
  const googleState = googleConnState(useEstadoGoogle(tenantId, recarga).estado);
  const [sendgridState, setSendgridState] = useState<SendgridState>("unknown");

  const load = useCallback(async () => {
    if (!tenantId) {
      setSocialErr("Selecciona un tenant.");
      setMetaState("unknown");
      setSendgridState("unknown");
      setLoading(false);
      return;
    }
    setSocialErr(null);

    const social = await fetchSocialStatus(tenantId);
    const statusError = Boolean(social.error);
    if (statusError) {
      setSocialErr(social.error ?? "No se pudo leer el estado social.");
    }
    const payload =
      social.data && typeof social.data === "object"
        ? (social.data as Record<string, unknown>)
        : null;
    const rows = normalizePlatformsFromPayload(payload);
    setMetaState(deriveConnState(rows, "meta", statusError));

    setSendgridState(await fetchSendgridState(tenantId));
    setLoading(false);
    setRefreshing(false);
  }, [tenantId]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    setRecarga((n) => n + 1);
    void load();
  };

  return (
    <div className="ndk-page ndk-fade-in min-h-screen text-white p-6">
      <NavigationBar backHref="/marketing">
        <span className="text-sm text-gray-400">Integraciones</span>
      </NavigationBar>
      <Link href="/marketing/integrations/interruptores" className="inline-flex items-center gap-1 text-sm text-teal-300 mb-4">
        Interruptores de Marketing (qué puede actuar en real) <ArrowRight className="w-4 h-4" />
      </Link>

      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-8">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-xl bg-gradient-to-br from-teal-500/20 to-cyan-500/20 border border-teal-500/30 shrink-0">
            <Plug className="w-8 h-8 text-teal-400" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-white m-0">Integraciones</h1>
            <p className="text-gray-400 mt-1 m-0 max-w-xl">
              Estado real de conexiones activas y configuración disponible. La conexión OAuth y envío en vivo se gestionan
              en las páginas enlazadas — esta vista no modifica integraciones.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing || !tenantId}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-sm text-gray-200 disabled:opacity-50"
        >
          {refreshing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          Actualizar estado
        </button>
      </div>

      {socialErr ? (
        <GlassCard className="p-4 mb-6 border-amber-500/25 bg-amber-500/5">
          <p className="text-amber-100/90 text-sm m-0 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {socialErr} Los indicadores OAuth pueden mostrar &quot;Desconocido&quot; hasta que el API responda.
          </p>
        </GlassCard>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-16 text-gray-400">
          <Loader2 className="w-8 h-8 animate-spin text-teal-400" />
        </div>
      ) : (
        <>
          <h2 className="text-lg font-semibold text-white mb-3">Integraciones activas</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-10">
            <SocialIntegrationCard
              title="Meta"
              description="Facebook e Instagram (OAuth). Estado en tiempo real desde el mismo endpoint que Conexiones sociales."
              anchor="social-meta"
              state={metaState}
            />
            <SocialIntegrationCard
              title="Google"
              description="Google (Ads, Analytics, YouTube) vía OAuth. Estado según respuesta del backend."
              anchor="social-google"
              state={googleState}
              google
            />
          </div>

          <h2 className="text-lg font-semibold text-white mb-3">Envío de email</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-10">
            <GlassCard
              className={`p-5 border-white/10 ${sendgridState === "configured" ? "ring-1 ring-emerald-500/25 border-emerald-500/20" : ""}`}
            >
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <h3 className="text-white font-semibold m-0">SendGrid</h3>
                  <p className="text-sm text-gray-500 m-0 mt-1">
                    Flag <code className="text-gray-400">sendgrid_live_enabled</code> del tenant (entorno y políticas del
                    backend). No se muestran secretos.
                  </p>
                </div>
                {sendgridBadge(sendgridState)}
              </div>
              {sendgridState === "configured" ? (
                <p className="text-sm text-emerald-400/90 m-0 mt-3">
                  Envío en vivo habilitado a nivel tenant. Ajustes finos en Administración si hace falta.
                </p>
              ) : null}
              {sendgridState === "configured" ? (
                <Link
                  href="/admin/config"
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500/90 hover:bg-emerald-500 text-white text-sm font-medium"
                >
                  Administrar
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : (
                <Link
                  href="/admin/config"
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-500/80 hover:bg-violet-500 text-white text-sm font-medium"
                >
                  {sendgridState === "not_configured" ? "Configurar" : "Revisar en Administración"}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )}
            </GlassCard>
          </div>

          <h2 className="text-lg font-semibold text-white mb-3">Próximamente</h2>
          <p className="text-sm text-gray-500 mb-4 m-0">
            Sin conexión simulada ni botones de OAuth. Integraciones planificadas:
          </p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {(["TikTok", "LinkedIn", "X", "Pinterest"] as const).map((name) => (
              <GlassCard key={name} className="p-4 border-white/10 opacity-80">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-white text-sm font-medium">{name}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-gray-400 border border-white/10">
                    Próximamente
                  </span>
                </div>
              </GlassCard>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
