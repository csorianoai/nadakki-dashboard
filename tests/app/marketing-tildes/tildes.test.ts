/** CX-10: tildes y codificación en las pantallas de marketing (textos visibles). */
import { readFileSync } from "fs";
import { join } from "path";

const R = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const MAL: Array<[string, RegExp[]]> = [
  ["app/autopilot/page.tsx", [/Proximos/, /Ultimo/, /Accion Manual/, /Campanas/, /optimizacion\b/, /Produccion/, /Simulacion/, /ejecucion/i, /Duracion/]],
  ["app/marketing/predictive/page.tsx", [/>Metricas/]],
  ["app/marketing/segments/page.tsx", [/Segmentacion/, /Campanas Usadas/, />Descripcion</, /"Descripcion breve/]],
  ["app/marketing/campaigns/[id]/page.tsx", [/>Descripcion</]],
  ["app/marketing/agents/[agentId]/page.tsx", [/>Ejecucion #/]],
  ["app/marketing/ab-testing/page.tsx", [/"Descripcion breve/]],
];

describe("tildes en pantallas de marketing (CX-10)", () => {
  it.each(MAL)("%s sin palabras sin tilde", (f, pats) => {
    const src = R(f);
    for (const p of pats) expect(src).not.toMatch(p);
  });
  it.each(MAL)("%s sin mojibake", (f) => {
    expect(R(f)).not.toMatch(/Ã[¡©­³ºñ]|â€|Â¿|�/);
  });
});
