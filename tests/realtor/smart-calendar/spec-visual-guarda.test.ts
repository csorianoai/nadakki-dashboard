/**
 * O3-D-CALENDARIO — guarda estática de e2e/realtor/visual/smart-calendar.spec.ts.
 * El spec real lo ejecuta la evidencia (navegador + build); aquí se comprueba, sin navegador,
 * que conserva sus casos y que la captura vigila la barra lateral además del total.
 */
import * as fs from "fs";
import * as path from "path";

const SPEC = fs.readFileSync(path.join(process.cwd(), "e2e", "realtor", "visual", "smart-calendar.spec.ts"), "utf8");

describe("O3-D-CALENDARIO spec visual de smart-calendar", () => {
  it.each(["positivo con DEMO", "negativo sin DEMO", "Sin datos todavía", "403"])("conserva el caso %s", (t) => {
    expect(SPEC).toContain(t);
  });

  it("la captura compara la barra lateral (≤12 %) y el total (≤20 %)", () => {
    expect(SPEC).toMatch(/THRESHOLD\s*=\s*0\.12/);
    expect(SPEC).toMatch(/THRESHOLD_TOTAL\s*=\s*0\.20/);
    expect(SPEC).toContain("media(29)");
    expect(SPEC).toContain("expect(diff.barra).toBeLessThanOrEqual(THRESHOLD)");
    expect(SPEC).toContain("expect(diff.total).toBeLessThanOrEqual(THRESHOLD_TOTAL)");
  });
});
