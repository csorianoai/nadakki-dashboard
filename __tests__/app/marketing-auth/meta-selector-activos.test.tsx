/** @jest-environment jsdom */
/**
 * MKT-META-1 (Customer Zero, 2-dic-2026, CX-01/CX-02/CX-05/CX-12): tras el OAuth no se elige ninguna página sola.
 * El usuario ve los activos que Meta autorizó, elige y confirma viendo nombre e ID; el estado se recarga al volver.
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import MetaActivosPanel from "@/app/marketing/social-connections/MetaActivosPanel";

jest.mock("@/lib/auth/token-storage", () => ({ tokenStorage: { getAccessToken: () => "jwt" } }));
jest.mock("@/lib/config/backend-url", () => ({ resolveBackendUrl: () => "https://api.test" }));

const T = "406def84-c76d-5b87-8e40-f7d412929c40";
let estado: Record<string, unknown>;
let llamadas: Array<{ url: string; method: string; body?: string }>;
const activos = {
  pages: [
    { id: "59633914943", name: "BUDHA FASHION", puede_publicar: true },
    { id: "1491377817391084", name: "Nadakki AI Suite", puede_publicar: true },
    { id: "77", name: "Solo lectura", puede_publicar: false },
  ],
  ad_accounts: [{ id: "act_898798596611548", name: "Nadakki" }],
  pixels: [{ id: "1201015699264466", name: "Pixel", ad_account_id: "act_898798596611548" }],
  faltan: [],
};

beforeEach(() => {
  estado = { connected: true, estado: "pendiente_seleccion", publish_ready: false, page_id: null };
  llamadas = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    llamadas.push({ url, method, body: init?.body as string | undefined });
    if (url.includes("/select/")) {
      const b = JSON.parse(String(init?.body));
      estado = { connected: true, estado: "listo", publish_ready: true, page_id: b.page_id, page_name: "Nadakki AI Suite",
                 ad_account_id: b.ad_account_id, ad_account_name: "Nadakki", pixel_id: b.pixel_id, granted_scopes: ["pages_manage_posts"] };
      return { ok: true, status: 200, json: async () => estado } as Response;
    }
    if (url.includes("/assets/")) return { ok: true, status: 200, json: async () => activos } as Response;
    return { ok: true, status: 200, json: async () => estado } as Response;
  }) as unknown as typeof fetch;
});

describe("Selector de activos Meta (MKT-META-1)", () => {
  it("pendiente: no hay página elegida y no se puede confirmar sin elegir", async () => {
    render(<MetaActivosPanel tenantId={T} refrescar={0} />);
    expect(await screen.findByTestId("meta-estado")).toHaveTextContent("falta elegir página");
    const radios = await screen.findAllByRole("radio");
    expect(radios.every((r) => !(r as HTMLInputElement).checked)).toBe(true);  // ninguna autoseleccionada
    expect(screen.getByRole("button", { name: "Revisar y confirmar" })).toBeDisabled();
    expect(screen.getByLabelText(/Solo lectura/)).toBeDisabled();
  });

  it("elige página, cuenta y píxel, confirma viendo nombre e ID y envía solo lo elegido", async () => {
    render(<MetaActivosPanel tenantId={T} refrescar={0} />);
    fireEvent.click(await screen.findByLabelText(/Nadakki AI Suite · ID 1491377817391084/));
    fireEvent.change(screen.getByLabelText("Cuenta publicitaria"), { target: { value: "act_898798596611548" } });
    fireEvent.change(await screen.findByLabelText("Píxel"), { target: { value: "1201015699264466" } });
    fireEvent.click(screen.getByRole("button", { name: "Revisar y confirmar" }));
    const dialogo = screen.getByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Nadakki AI Suite");
    expect(dialogo).toHaveTextContent("ID 1491377817391084");
    expect(dialogo).toHaveTextContent("ID act_898798596611548");
    expect(dialogo).toHaveTextContent("ID 1201015699264466");
    expect(dialogo).toHaveTextContent("no publica contenido ni activa campañas");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar estos activos" }));
    await waitFor(() => expect(screen.getByTestId("meta-estado")).toHaveTextContent("Listo para publicar"));
    const sel = llamadas.find((l) => l.method === "POST");
    expect(sel?.url).toBe(`https://api.test/auth/meta/select/${T}`);
    expect(JSON.parse(String(sel?.body))).toEqual({ page_id: "1491377817391084", ad_account_id: "act_898798596611548",
                                                     pixel_id: "1201015699264466" });
    expect(screen.getByTestId("meta-activos-actuales")).toHaveTextContent("Nadakki AI Suite · ID 1491377817391084");
  });

  it("al volver a la pestaña tras el OAuth recarga el estado (CX-12)", async () => {
    render(<MetaActivosPanel tenantId={T} refrescar={0} />);
    await screen.findByTestId("meta-estado");
    const antes = llamadas.filter((l) => l.url.includes("/status/")).length;
    estado = { ...estado, estado: "vencido", publish_ready: false };
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(screen.getByTestId("meta-estado")).toHaveTextContent("vuelve a conectar"));
    expect(llamadas.filter((l) => l.url.includes("/status/")).length).toBeGreaterThan(antes);
  });

  it("no muestra nada si Meta no está conectado y nunca pide activos", async () => {
    estado = { connected: false, estado: "no_conectado", publish_ready: false };
    const { container } = render(<MetaActivosPanel tenantId={T} refrescar={0} />);
    await waitFor(() => expect(llamadas.length).toBe(1));
    expect(container).toBeEmptyDOMElement();
    expect(llamadas.some((l) => l.url.includes("/assets/"))).toBe(false);
  });
});
