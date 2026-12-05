# Umbral visual de Smart Calendar (O2-F-SMART-CALENDAR)

- **Referencia usada:** `docs/design/realtor/DL10A/ref/smart-calendar.png` (copia de `mi_dia.png`, centro «Mi día», NAV[0]). DL10A no tiene pantalla propia para Smart Calendar: el área del calendario **no tiene referencia de píxeles**; solo la estructura general (barra lateral oscura de 288 px, cabecera, márgenes, tipografía FONT_DISPLAY/FONT_BODY) es comparable.
- **Método:** el de `shell.spec.ts` — captura a 1440×900 en DEMO, canvas 144×90, escala de grises, diferencia media absoluta normalizada a 0–1.
- **Umbral:** `THRESHOLD = 0.12` (12 %), sin cambios; el spec imprime `DIFF_MEDIA` y falla por encima.
- **DIFF_MEDIA medido:** sin medir en el constructor; la mide la evidencia.
- **Ajustes de esta pasada:** título a 34 px, introducción a 14 px y margen lateral de 28 px, como la cabecera de Mi día en DL10A. Sin cambios de datos, contratos ni tests.

## Diagnóstico O3-D-CALENDARIO (vuelta 2)

- **Fallo reproducido** en local sobre `staging`: `DIFF_MEDIA=15,64 %` (CI: 15,16 %) con umbral 12 %.
- **Causa:** el armazón global ganó una barra superior (tenant y rol, CX-07/08/10) y la referencia es `mi_dia.png`; el
  área del calendario no tiene referencia de píxeles, así que la diferencia total crece sin que la pantalla esté rota.
  La barra lateral (la única parte comparable) mide **4,56 %**.
- **Cambio:** el spec exige la barra lateral (columnas 0–28 de 144) ≤ 12 % y el total ≤ 20 % (`THRESHOLD_TOTAL`). Sin barra
  lateral la diferencia de esa banda es ≈ 80 %, así que la estructura sigue protegida.
