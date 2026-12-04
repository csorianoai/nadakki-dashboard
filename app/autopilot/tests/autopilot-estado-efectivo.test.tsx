/** CX-11: el Autopilot muestra el estado efectivo real y ningún ciclo si el programador o el autopiloto están apagados. */
import React from "react";
import { render, screen, waitFor } from "@testing-library/react";

jest.mock("@/contexts/TenantContext", () => ({ useTenant: () => ({ tenantId: "t1" }) }));
jest.mock("@/lib/scheduler-status", () => ({
  fetchSchedulerStatus: jest.fn(),
  formatBool: (v?: boolean) => (v === undefined ? "—" : v ? "Sí" : "No"),
}));
jest.mock("@/lib/api/autopilot", () => ({
  fetchActiveCampaigns: jest.fn().mockResolvedValue({ campaigns: [] }),
  fetchBestActions: jest.fn().mockResolvedValue({ best_actions: [] }),
  triggerAutopilotCycle: jest.fn(),
}));
jest.mock("@/app/autopilot/interruptores", () => ({ fetchInterruptoresEfectivos: jest.fn() }));

import AutopilotPage from "@/app/autopilot/page";
import { fetchSchedulerStatus } from "@/lib/scheduler-status";
import { fetchInterruptoresEfectivos } from "@/app/autopilot/interruptores";

const SLOTS = ["2026-12-05T00:00:00Z", "2026-12-05T06:00:00Z"];
const estado = (enabled: boolean) => ({
  enabled,
  jobs_count: 3,
  ame_autopilot: { schedule: "0,6,12,18:00 UTC", next_timeslices: SLOTS, dry_run_mode: false },
});

function montar(sched: boolean, sw: { scheduler: boolean; autopilot: boolean } | null) {
  (fetchSchedulerStatus as jest.Mock).mockResolvedValue({ ok: true, data: estado(sched) });
  (fetchInterruptoresEfectivos as jest.Mock).mockResolvedValue(sw);
  return render(<AutopilotPage />);
}

describe("Autopilot — estado efectivo (CX-11)", () => {
  it("programador apagado: sin próximos ciclos y lo dice", async () => {
    montar(false, { scheduler: true, autopilot: true });
    await waitFor(() => expect(screen.getByText("Deshabilitado")).toBeTruthy());
    expect(screen.queryByText("Próximos ciclos")).toBeNull();
    expect(screen.getByTestId("ciclos-apagado")).toBeTruthy();
  });

  it("interruptor SW-2 del programador apagado: ningún ciclo", async () => {
    montar(true, { scheduler: false, autopilot: true });
    await waitFor(() => expect(screen.getByTestId("ciclos-apagado")).toBeTruthy());
    expect(screen.queryByText("Próximos ciclos")).toBeNull();
  });

  it("interruptor SW-2 del autopiloto apagado: ningún ciclo", async () => {
    montar(true, { scheduler: true, autopilot: false });
    await waitFor(() => expect(screen.getByTestId("ciclos-apagado")).toBeTruthy());
    expect(screen.queryByText("Próximos ciclos")).toBeNull();
  });

  it("sin poder verificar los interruptores: cierra (no muestra ciclos)", async () => {
    montar(true, null);
    await waitFor(() => expect(screen.getByTestId("ciclos-apagado")).toBeTruthy());
    expect(screen.queryByText("Próximos ciclos")).toBeNull();
  });

  it("todo encendido: muestra los próximos ciclos", async () => {
    montar(true, { scheduler: true, autopilot: true });
    await waitFor(() => expect(screen.getByText("Próximos ciclos")).toBeTruthy());
    expect(screen.queryByTestId("ciclos-apagado")).toBeNull();
  });
});
