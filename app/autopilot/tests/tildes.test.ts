/** CX-10: tildes y codificación en los textos visibles del Autopilot (alcance de la tarjeta DASHMKT-CX10-CX11). */
import { readFileSync } from "fs";
import { join } from "path";

const R = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const MAL: Array<[string, RegExp[]]> = [
  ["app/autopilot/page.tsx", [/Proximos/, /Ultimo/, /Accion Manual/, /Campanas/, /optimizacion\b/, /Produccion/, /Simulacion/, /ejecucion/i, /Duracion/]],
];

describe("tildes en el Autopilot (CX-10)", () => {
  it.each(MAL)("%s sin palabras sin tilde", (f, pats) => {
    const src = R(f);
    for (const p of pats) expect(src).not.toMatch(p);
  });
  it.each(MAL)("%s sin mojibake", (f) => {
    expect(R(f)).not.toMatch(/Ã[¡©­³ºñ]|â€|Â¿|�/);
  });
});
