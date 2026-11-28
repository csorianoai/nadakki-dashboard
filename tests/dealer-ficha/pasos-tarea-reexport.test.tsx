/**
 * lib/dealer/pasos-tarea.tsx re-exporta el PasosDeTarea del motor de onboarding: las 12 pantallas de Autos que lo
 * importan desde lib usan exactamente el componente generico, y en Autos (sin --onb-*) se ven con los --dcc-* de antes.
 */
import { render, screen } from "@testing-library/react";
import * as lib from "@/lib/dealer/pasos-tarea";
import * as motor from "@/components/ai/onboarding/PasosDeTarea";
import * as progreso from "@/lib/agents/onboarding/progreso";

test("lib re-exporta los mismos objetos del motor (no una copia)", () => {
  expect(lib.PasosDeTarea).toBe(motor.PasosDeTarea);
  expect(lib.resumenPasos).toBe(motor.resumenPasos);
  expect(lib.avisarProgreso).toBe(motor.avisarProgreso);
  expect(lib.EVENTO_PROGRESO).toBe(progreso.EVENTO_PROGRESO);
  expect(lib.EVENTO_PROGRESO).toBe("nadakki:progreso");
});

test("en Autos los colores caen en los --dcc-* de siempre", () => {
  render(
    <lib.PasosDeTarea
      titulo="Cargar un auto"
      pasos={[
        { id: "datos", titulo: "Cargar los datos", hecho: true },
        { id: "compra", titulo: "Registrar la compra", hecho: false, enlace: "/autos/dealer/inventario/v1/registrar" },
      ]}
    />,
  );
  expect(screen.getByTestId("paso-enlace-compra").className).toContain("focus:outline-[var(--onb-accent,var(--dcc-teal))]");
  expect(screen.getByRole("region", { name: "Cargar un auto" }).className).toContain(
    "border-[var(--onb-border,var(--dcc-border-strong))]",
  );
  expect(screen.getByText("✓").className).toContain("text-[var(--onb-accent,var(--dcc-teal))]");
});
