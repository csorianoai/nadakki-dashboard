/** CX-10 (parte 2): textos visibles sin tilde que quedaban en ab-testing, agents/[agentId] y campaigns/[id]. */
import { readFileSync } from "fs";
import { join } from "path";

const R = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const MAL: Array<[string, RegExp[]]> = [
  ["app/marketing/ab-testing/page.tsx", [/"En Ejecucion"/, /Estadisticamente/, /Significancia Estadistica/, />Descripcion</]],
  ["app/marketing/agents/[agentId]/page.tsx", [/Ultima Ejec/, />Informacion del/, />Categoria</, />Version</]],
  ["app/marketing/campaigns/[id]/page.tsx", [/"Campana no encontrada"/, />Informacion</, />Estadisticas</]],
  ["app/marketing/predictive/page.tsx", [/Prediccion semanal/]],
  ["app/marketing/segments/page.tsx", [/Dias desde/, /ultima (actividad|interaccion)/, /Numero (total|de empleados)/, /Tamano de/, /"Pais"/, /Puntuacion basada/]],
  ["app/marketing/ab-testing/page.tsx", [/Diseno Visual/]],
];

describe("tildes pendientes en detalle de marketing (CX-10)", () => {
  it.each(MAL)("%s sin palabras sin tilde", (f, pats) => {
    const src = R(f);
    for (const p of pats) expect(src).not.toMatch(p);
  });
});
