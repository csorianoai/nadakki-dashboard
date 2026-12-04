"use client";
/**
 * SW-3 · Interruptores administrativos de Marketing (#3144, CX-04).
 * Consume GET /api/v1/marketing/interruptores y PUT /api/v1/marketing/interruptores/{canal} (SW-2).
 * Muestra el estado EFECTIVO por canal y capa (kill switch global > entorno > plataforma > tenant), el motivo del
 * bloqueo y si hay credencial (solo sí/no, nunca el secreto). Encender exige motivo y confirmación explícita;
 * apagar es inmediato. El backend decide: esta pantalla no habilita nada por sí sola.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Loader2, Power, ShieldAlert } from "lucide-react";
import GlassCard from "@/components/ui/GlassCard";
import { useTenant } from "@/contexts/TenantContext";
import { tokenStorage } from "@/lib/auth/token-storage";

const BASE = "/api/v1/marketing";
interface Meta { encendido: boolean; version: number; motivo?: string | null; actualizado_por?: string; actualizado_en?: string }
interface Capa { capa: string; encendido: boolean; motivo: string | null }
interface Canal { canal: string; permitido: boolean; motivo: string | null; capas: Capa[]; credencial_disponible: boolean; global: Meta | null; tenant: Meta | null }
interface Estado {
  tenant_id: string; esquema_aplicado: boolean; kill_switch_global: string | null;
  master: { global: Meta | null; tenant: Meta | null }; canales: Canal[];
  stripe: { modo: string; motivo: string; credencial_disponible: boolean };
  puede_cambiar_tenant: boolean; puede_cambiar_global: boolean;
}
type Alcance = "tenant" | "global";
interface Evento { tenant_id: string | null; channel: string; old_enabled: boolean | null; new_enabled: boolean; old_version: number | null; new_version: number; actor: string; actor_role: string; reason: string | null; created_at: string }
function eventoValido(e: Evento, tenantId: string): boolean {
  return Boolean(e && (e.tenant_id === null || e.tenant_id === tenantId) && typeof e.channel === "string"
    && (e.old_enabled === null || typeof e.old_enabled === "boolean") && typeof e.new_enabled === "boolean"
    && (e.old_version === null || Number.isInteger(e.old_version)) && Number.isInteger(e.new_version)
    && typeof e.actor === "string" && typeof e.actor_role === "string" && (e.reason === null || typeof e.reason === "string")
    && typeof e.created_at === "string" && Number.isFinite(Date.parse(e.created_at.replace(" ", "T"))));
}
interface Pendiente { canal: string; alcance: Alcance; version: number }

const NOMBRES: Record<string, string> = {
  master: "Interruptor principal", social_publish: "Publicación en Facebook e Instagram", scheduler: "Programador de publicaciones",
  autopilot: "Autopiloto", whatsapp: "Envío por WhatsApp", email: "Envío de correo", google_ads: "Publicación en Google Ads",
  meta_ads: "Anuncios de Meta", budget: "Reservas de presupuesto",
};

function explicar(motivo: string | null): string {
  if (!motivo) return "Estado bloqueado sin motivo verificable.";
  if (motivo === "kill_switch_global_env" || motivo === "kill_switch_global") return "Parada de emergencia global activa: todo está bloqueado.";
  if (motivo === "esquema_interruptores_ausente") return "La migración de interruptores no está aplicada: todo queda bloqueado.";
  if (motivo.startsWith("no_verificable")) return "No se pudo verificar el estado: por seguridad queda bloqueado.";
  const env = motivo.match(/^env_(.+)_apagado$/);
  if (env) return `La variable ${env[1]} está apagada en el servidor.`;
  const capa = motivo.match(/^(global|tenant)_(.+)_apagado$/);
  if (capa) {
    const nivel = capa[1] === "global" ? "de la plataforma" : "de tu institución";
    return `${NOMBRES[capa[2]] ?? capa[2]} ${nivel}: apagado.`;
  }
  return motivo;
}

const MENSAJES: Record<string, string> = {
  rol_insuficiente: "Tu rol no permite cambiar este interruptor.",
  confirmacion_requerida: "Falta confirmar.",
  motivo_requerido: "Escribe el motivo para encenderlo.",
  canal_solo_lectura: "Este canal es de solo lectura.",
};

function cabeceras(tenantId: string, jwt: string): Record<string, string> {
  return { Accept: "application/json", "Content-Type": "application/json", "X-Tenant-ID": tenantId, Authorization: `Bearer ${jwt}` };
}

async function detalle(res: Response): Promise<string> {
  const d = await res.json().then((j) => j?.detail, () => null);
  if (res.status === 409) return "Otra persona cambió este interruptor. Se recargó el estado; revisa y vuelve a intentarlo.";
  if (typeof d === "string") return MENSAJES[d] ?? d;
  return `HTTP ${res.status}`;
}

function Interruptor({ meta, alcance, canal, puede, onPedir, onApagar, ocupado }: {
  meta: Meta | null; alcance: Alcance; canal: string; puede: boolean; ocupado: boolean;
  onPedir: (p: Pendiente) => void; onApagar: (canal: string, alcance: Alcance, version: number) => void;
}) {
  const on = Boolean(meta?.encendido);
  const version = meta?.version ?? 0;
  const etiqueta = alcance === "global" ? "Plataforma" : "Institución";
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-gray-400 w-24">{etiqueta}</span>
      <span className={on ? "text-emerald-400" : "text-gray-300"}>{on ? "Encendido" : "Apagado"}</span>
      {meta && <span className="text-xs text-gray-400">Último cambio: {meta.actualizado_por ?? "No registrado"} · {meta.actualizado_en ?? "No registrado"}</span>}
      {puede && (
        <button type="button" disabled={ocupado}
          aria-label={`${on ? "Apagar" : "Encender"} ${NOMBRES[canal] ?? canal} (${etiqueta})`}
          onClick={() => (on ? onApagar(canal, alcance, version) : onPedir({ canal, alcance, version }))}
          className={`ml-auto px-3 py-1 rounded-lg ${on ? "bg-red-500/20 text-red-200" : "bg-emerald-500/20 text-emerald-200"}`}>
          {on ? "Apagar" : "Encender"}
        </button>
      )}
    </div>
  );
}

export default function Interruptores() {
  const { tenantId } = useTenant();
  if (!tenantId) return <p role="alert" className="p-6 text-gray-300">No hay institución verificada.</p>;
  return <InterruptoresTenant key={tenantId} tenantId={tenantId} />;
}

function InterruptoresTenant({ tenantId }: { tenantId: string }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [historial, setHistorial] = useState("Cargando historial…");
  const carga = useRef(0);
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [motivo, setMotivo] = useState("");
  const [confirmado, setConfirmado] = useState(false);
  const lock = useRef(false);
  const verifiedToken = useRef<string | null>(null);
  const activo = useRef(false);

  const cargar = useCallback(async () => {
    const revision = ++carga.current;
    verifiedToken.current = null;
    setEstado(null);
    setEventos([]); setHistorial("Cargando historial…");
    try {
      const jwt = tokenStorage.getAccessToken();
      if (!jwt) throw new Error("Sesión no verificada.");
      const res = await fetch(`${BASE}/interruptores`, { headers: cabeceras(tenantId, jwt), cache: "no-store" });
      if (!activo.current || revision !== carga.current) return;
      if (!res.ok) { const mensaje = await detalle(res); if (activo.current && revision === carga.current && jwt === tokenStorage.getAccessToken()) setError(mensaje); return; }
      const nuevo: Estado = await res.json();
      if (!activo.current || revision !== carga.current) return;
      if (nuevo?.tenant_id !== tenantId || jwt !== tokenStorage.getAccessToken()) {
        setError("No se pudo verificar la institución o la sesión. No se permiten cambios.");
        return;
      }
      verifiedToken.current = jwt;
      setEstado(nuevo);
      try {
        const resp = await fetch(`${BASE}/interruptores/eventos`, { headers: cabeceras(tenantId, jwt), cache: "no-store" });
        const body = resp.ok ? await resp.json() : null;
        if (!activo.current || revision !== carga.current || jwt !== tokenStorage.getAccessToken()) return;
        if (resp.status === 403) { setHistorial("Tu rol no permite consultar el historial."); return; }
        if (!resp.ok || !Array.isArray(body?.eventos) || !body.eventos.every((e: Evento) => eventoValido(e, tenantId))) {
          setHistorial("No se pudo verificar el historial."); return;
        }
        setEventos(body.eventos); setHistorial(body.eventos.length ? "" : "No hay cambios registrados.");
      } catch {
        if (activo.current && revision === carga.current && jwt === tokenStorage.getAccessToken()) setHistorial("No se pudo cargar el historial.");
      }
    } catch {
      if (activo.current && revision === carga.current) setError("No se pudo cargar el estado de los interruptores.");
    }
  }, [tenantId]);
  useEffect(() => {
    activo.current = true;
    void cargar();
    return () => { activo.current = false; verifiedToken.current = null; };
  }, [cargar]);

  const limpiar = () => { setPendiente(null); setMotivo(""); setConfirmado(false); };
  const cambiar = async (canal: string, alcance: Alcance, version: number, encendido: boolean, razon?: string) => {
    if (lock.current || !activo.current || !estado || estado.tenant_id !== tenantId || !estado.esquema_aplicado) return;
    if (!(alcance === "global" ? estado.puede_cambiar_global : estado.puede_cambiar_tenant)) return;
    if (encendido && (!confirmado || !razon?.trim() || razon.length > 500)) return;
    const jwt = verifiedToken.current;
    if (!jwt || jwt !== tokenStorage.getAccessToken()) {
      limpiar();
      setError("La sesión cambió. Revisa el estado antes de volver a intentar.");
      await cargar();
      return;
    }
    lock.current = true;
    setOcupado(true);
    setError(null);
    try {
      const res = await fetch(`${BASE}/interruptores/${encodeURIComponent(canal)}`, {
        method: "PUT", headers: cabeceras(tenantId, jwt),
        body: JSON.stringify({ encendido, version_esperada: version, alcance, motivo: razon ?? null, confirmar: encendido }),
      });
      if (!res.ok && activo.current) setError(await detalle(res));
    } catch {
      if (activo.current) setError("No se pudo confirmar el cambio. Se recargará el estado; no se presume éxito.");
    } finally {
      if (activo.current) {
        limpiar();
        await cargar();
        setOcupado(false);
      }
      lock.current = false;
    }
  };

  if (!estado) {
    return (
      <div className="p-6 text-gray-300">
        {error ? <p role="alert">{error}</p> : <p><Loader2 className="inline w-4 h-4 animate-spin" /> Cargando interruptores…</p>}
      </div>
    );
  }
  const filas: Array<{ canal: string; global: Meta | null; tenant: Meta | null; c?: Canal }> = [
    { canal: "master", global: estado.master.global, tenant: estado.master.tenant },
    ...estado.canales.map((c) => ({ canal: c.canal, global: c.global, tenant: c.tenant, c })),
  ];

  return (
    <div className="p-6 space-y-4 max-w-4xl">
      <div>
        <Link href="/marketing/integrations" className="text-sm text-gray-400">← Integraciones</Link>
        <h1 className="text-2xl font-semibold text-white mt-2">Interruptores de Marketing</h1>
        <p className="text-gray-400 text-sm">
          Todo empieza apagado. Un canal solo actúa en real si están encendidos el principal y el canal, en la plataforma y en tu
          institución, y no hay parada de emergencia. Encender aquí no aprueba piezas ni gasto: cada publicación y cada tope
          siguen necesitando su aprobación.
        </p>
      </div>
      {estado.kill_switch_global && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-500/15 border border-red-500/40 p-3 text-red-200">
          <ShieldAlert className="w-5 h-5" /> {explicar(estado.kill_switch_global)}
        </p>
      )}
      {!estado.esquema_aplicado && <p role="alert" className="text-amber-300">{explicar("esquema_interruptores_ausente")}</p>}
      {error && <p role="alert" className="text-red-300">{error}</p>}

      {pendiente && (
        <GlassCard className="p-4" hover={false}>
          <h2 className="text-white font-semibold m-0 mb-2">
            Encender {NOMBRES[pendiente.canal] ?? pendiente.canal} ({pendiente.alcance === "global" ? "plataforma" : "institución"})
          </h2>
          <label className="block text-sm text-gray-300">Motivo
            <input value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} className="block w-full mt-1 rounded bg-black/30 p-2 text-white" />
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-300 mt-2">
            <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} />
            Confirmo que esto permite acciones reales hacia clientes o proveedores en este canal.
          </label>
          <div className="flex gap-2 mt-3">
            <button type="button" disabled={ocupado || !confirmado || !motivo.trim()}
              onClick={() => cambiar(pendiente.canal, pendiente.alcance, pendiente.version, true, motivo.trim())}
              className="px-3 py-1 rounded-lg bg-emerald-600 text-white disabled:opacity-40">Confirmar y encender</button>
            <button type="button" onClick={() => { setPendiente(null); setMotivo(""); setConfirmado(false); }}
              className="px-3 py-1 rounded-lg bg-white/10 text-gray-200">Cancelar</button>
          </div>
        </GlassCard>
      )}

      {filas.map(({ canal, global, tenant, c }) => (
        <GlassCard key={canal} className="p-4" hover={false}>
          <div data-testid={`canal-${canal}`} className="space-y-2">
            <div className="flex items-center gap-2">
              <Power className="w-4 h-4 text-gray-400" />
              <h2 className="text-white font-semibold m-0">{NOMBRES[canal] ?? canal}</h2>
              {c && (
                <span className={`ml-auto text-sm ${c.permitido ? "text-emerald-400" : "text-red-300"}`}>
                  {c.permitido ? "Permitido" : "Bloqueado"}
                </span>
              )}
            </div>
            {c && !c.permitido && <p className="text-sm text-gray-300 m-0">{explicar(c.motivo)}</p>}
            {c && <p className="text-xs text-gray-500 m-0">Credencial del servidor: {c.credencial_disponible ? "disponible" : "no configurada"}</p>}
            <Interruptor meta={global} alcance="global" canal={canal} puede={estado.esquema_aplicado && estado.puede_cambiar_global} ocupado={ocupado}
              onPedir={setPendiente} onApagar={(k, a, v) => cambiar(k, a, v, false)} />
            <Interruptor meta={tenant} alcance="tenant" canal={canal} puede={estado.esquema_aplicado && estado.puede_cambiar_tenant} ocupado={ocupado}
              onPedir={setPendiente} onApagar={(k, a, v) => cambiar(k, a, v, false)} />
          </div>
        </GlassCard>
      ))}

      <GlassCard className="p-4" hover={false}>
        <section data-testid="historial-interruptores" className="space-y-2">
          <h2 className="text-white font-semibold">Historial de cambios</h2>
          {historial && <p role="status" className="text-sm text-gray-300">{historial}</p>}
          {eventos.map((e, i) => <article key={`${e.created_at}-${e.channel}-${i}`} className="text-sm text-gray-300 border-b border-white/10 py-2">
            <p>{NOMBRES[e.channel] ?? e.channel} · {e.tenant_id === null ? "Plataforma" : "Institución"} · {e.old_enabled === null ? "Sin estado previo" : e.old_enabled ? "Encendido" : "Apagado"} → {e.new_enabled ? "Encendido" : "Apagado"}</p>
            <p>{e.actor} ({e.actor_role}) · {e.created_at}</p><p>Motivo: {e.reason ?? "No registrado"}</p>
          </article>)}
        </section>
      </GlassCard>
      <GlassCard className="p-4" hover={false}>
        <div data-testid="canal-stripe">
          <h2 className="text-white font-semibold m-0">Cobros (Stripe)</h2>
          <p className="text-sm text-gray-300 m-0">Solo lectura: {estado.stripe.motivo}. Credencial del servidor: {estado.stripe.credencial_disponible ? "disponible" : "no configurada"}.</p>
        </div>
      </GlassCard>
    </div>
  );
}
