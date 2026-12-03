"use client";

/**
 * MKT-META-1 (Customer Zero, 2-dic-2026, CX-01/CX-02/CX-05/CX-12/CX-14): Meta no elige página sola.
 * Tras el OAuth la conexión queda pendiente; aquí el usuario elige página, cuenta publicitaria y píxel entre los
 * activos que Meta autorizó, confirma viendo nombre e ID, y ve el estado (publicar listo o no, permisos, sincronización).
 * Backend: GET /auth/meta/status, GET /auth/meta/assets, POST /auth/meta/select (sin tokens en ninguna respuesta).
 */
import { useCallback, useEffect, useState } from "react";
import { tokenStorage } from "@/lib/auth/token-storage";
import { resolveBackendUrl } from "@/lib/config/backend-url";

type Activo = { id: string; name?: string | null; puede_publicar?: boolean; ad_account_id?: string };
export type EstadoMeta = {
  connected: boolean;
  estado: "no_conectado" | "pendiente_seleccion" | "listo" | "vencido";
  publish_ready: boolean;
  page_id?: string | null;
  page_name?: string | null;
  ad_account_id?: string | null;
  ad_account_name?: string | null;
  pixel_id?: string | null;
  granted_scopes?: string[];
  last_sync_at?: string | null;
};
type Activos = { pages: Activo[]; ad_accounts: Activo[]; pixels: Activo[]; faltan: string[] };

const ETIQUETA: Record<EstadoMeta["estado"], string> = {
  no_conectado: "No conectado",
  pendiente_seleccion: "Conectado: falta elegir página y cuenta. No se publica nada hasta confirmar.",
  listo: "Listo para publicar (solo piezas aprobadas)",
  vencido: "Autorización vencida: vuelve a conectar Meta",
};

function cabeceras(): Record<string, string> {
  const t = tokenStorage.getAccessToken();
  return { Accept: "application/json", "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) };
}

export default function MetaActivosPanel({ tenantId, refrescar }: { tenantId: string; refrescar: number }) {
  const base = `${resolveBackendUrl()}/auth/meta`;
  const tid = encodeURIComponent(tenantId);
  const [estado, setEstado] = useState<EstadoMeta | null>(null);
  const [activos, setActivos] = useState<Activos | null>(null);
  const [sel, setSel] = useState({ page_id: "", ad_account_id: "", pixel_id: "" });
  const [confirmando, setConfirmando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const r = await fetch(`${base}/status/${tid}`, { headers: cabeceras() });
    const e = r.ok ? ((await r.json()) as EstadoMeta) : null;
    setEstado(e);
    if (e?.connected && e.estado !== "vencido") {
      const a = await fetch(`${base}/assets/${tid}`, { headers: cabeceras() });
      setActivos(a.ok ? ((await a.json()) as Activos) : null);
      if (!a.ok) setMensaje(a.status === 403 ? "Solo quien conectó Meta puede elegir los activos." : `No se pudieron leer los activos (HTTP ${a.status}).`);
    } else {
      setActivos(null);
    }
  }, [base, tid]);

  // CX-12: el OAuth abre otra pestaña; al volver a esta, el estado se recarga solo.
  useEffect(() => {
    void cargar();
    const alVolver = () => {
      if (document.visibilityState === "visible") void cargar();
    };
    window.addEventListener("focus", alVolver);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.removeEventListener("focus", alVolver);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [cargar, refrescar]);

  if (!estado || !estado.connected) return null;

  const pagina = activos?.pages.find((p) => p.id === sel.page_id);
  const cuenta = activos?.ad_accounts.find((c) => c.id === sel.ad_account_id);
  const pixeles = (activos?.pixels ?? []).filter((p) => p.ad_account_id === sel.ad_account_id);

  const pixel = pixeles.find((p) => p.id === sel.pixel_id);
  const seleccionValida = pagina?.puede_publicar === true && (!sel.ad_account_id || !!cuenta) && (!sel.pixel_id || !!pixel);

  const confirmar = async () => {
    if (!seleccionValida) { setConfirmando(false); setMensaje("Revisa los activos autorizados antes de confirmar."); return; }
    setMensaje(null);
    const cuerpo = { page_id: sel.page_id, ad_account_id: sel.ad_account_id || null, pixel_id: sel.pixel_id || null };
    const r = await fetch(`${base}/select/${tid}`, { method: "POST", headers: cabeceras(), body: JSON.stringify(cuerpo) });
    setConfirmando(false);
    if (!r.ok) {
      const d = (await r.json().catch(() => ({}))) as { detail?: string };
      setMensaje(`Meta no confirmó la selección: ${d.detail ?? `HTTP ${r.status}`}`);
      return;
    }
    setEstado((await r.json()) as EstadoMeta);
    setMensaje("Activos confirmados.");
  };

  return (
    <section aria-label="Activos de Meta" className="mt-4 rounded-xl border border-white/10 p-4 text-sm">
      <p className={estado.publish_ready ? "text-green-400" : "text-amber-300"} data-testid="meta-estado">
        {ETIQUETA[estado.estado]}
      </p>
      {estado.page_id ? (
        <dl className="mt-2 grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-gray-300" data-testid="meta-activos-actuales">
          <dt>Página</dt><dd>{estado.page_name} · ID {estado.page_id}</dd>
          <dt>Cuenta publicitaria</dt><dd>{estado.ad_account_id ? `${estado.ad_account_name ?? ""} · ID ${estado.ad_account_id}` : "Sin elegir"}</dd>
          <dt>Píxel</dt><dd>{estado.pixel_id ? `ID ${estado.pixel_id}` : "Sin elegir"}</dd>
          <dt>Permisos</dt><dd>{(estado.granted_scopes ?? []).join(", ") || "—"}</dd>
          <dt>Última sincronización</dt><dd>{estado.last_sync_at ? new Date(estado.last_sync_at).toLocaleString() : "—"}</dd>
        </dl>
      ) : null}

      {activos ? (
        <div className="mt-3 space-y-3">
          {activos.faltan.length ? (
            <p className="text-amber-300">Faltan permisos en Meta: {activos.faltan.join(", ")}</p>
          ) : null}
          <fieldset>
            <legend className="mb-1 text-gray-400">Elige la página donde se publicará</legend>
            {activos.pages.map((p) => (
              <label key={p.id} className="flex items-center gap-2">
                <input type="radio" name="meta-pagina" value={p.id} disabled={p.puede_publicar !== true}
                  checked={sel.page_id === p.id} onChange={() => setSel((s) => ({ ...s, page_id: p.id }))} />
                {p.name} · ID {p.id}{p.puede_publicar !== true ? " (sin permiso para publicar)" : ""}
              </label>
            ))}
          </fieldset>
          <label className="block">
            <span className="text-gray-400">Cuenta publicitaria</span>
            <select aria-label="Cuenta publicitaria" className="ml-2 bg-transparent" value={sel.ad_account_id}
              onChange={(e) => setSel((s) => ({ ...s, ad_account_id: e.target.value, pixel_id: "" }))}>
              <option value="">Ninguna</option>
              {activos.ad_accounts.map((c) => <option key={c.id} value={c.id}>{c.name} · ID {c.id}</option>)}
            </select>
          </label>
          {pixeles.length ? (
            <label className="block">
              <span className="text-gray-400">Píxel</span>
              <select aria-label="Píxel" className="ml-2 bg-transparent" value={sel.pixel_id}
                onChange={(e) => setSel((s) => ({ ...s, pixel_id: e.target.value }))}>
                <option value="">Ninguno</option>
                {pixeles.map((p) => <option key={p.id} value={p.id}>{p.name} · ID {p.id}</option>)}
              </select>
            </label>
          ) : null}
          {confirmando && pagina ? (
            <div role="alertdialog" aria-label="Confirmar activos" className="rounded-lg bg-white/5 p-3">
              <p>Página seleccionada: <strong>{pagina.name}</strong> (ID {pagina.id}).</p>
              <p>Cuenta publicitaria: {cuenta ? <><strong>{cuenta.name}</strong> (ID {cuenta.id})</> : "Ninguna"}.</p>
              <p>Píxel: {pixel ? <><strong>{pixel.name}</strong> (ID {pixel.id})</> : "Ninguno"}.</p>
              <p>Confirmar estos activos no publica contenido ni activa campañas.</p>
              <button type="button" className="mt-2 mr-2 rounded bg-blue-600 px-3 py-1 disabled:opacity-40" disabled={!seleccionValida} onClick={() => void confirmar()}>
                Confirmar estos activos
              </button>
              <button type="button" className="mt-2 rounded px-3 py-1" onClick={() => setConfirmando(false)}>Cancelar</button>
            </div>
          ) : (
            <button type="button" disabled={!seleccionValida} className="rounded bg-blue-600 px-3 py-1 disabled:opacity-40"
              onClick={() => setConfirmando(true)}>
              Revisar y confirmar
            </button>
          )}
        </div>
      ) : null}
      {mensaje ? <p role="status" className="mt-2 text-gray-300">{mensaje}</p> : null}
    </section>
  );
}
