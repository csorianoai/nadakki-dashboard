"use client";

import { BienvenidaPrimerosPasos } from "@/components/ai/onboarding/BienvenidaPrimerosPasos";
import LegalHomeContent from "@/components/legal/LegalHomeContent";
import { LegalTaskExecuteProvider } from "@/hooks/useExecuteLegalTask";

export default function LegalForgeHomePage() {
  return (
    <LegalTaskExecuteProvider>
      {/* Primeros pasos del despacho (motor de onboarding): solo en Mi despacho y en línea, no flota, para no chocar
          con el botón Ayuda de abajo a la derecha. Sin core legal activo (404 CORE_NO_ACTIVO) o con todo hecho no pinta nada. */}
      <BienvenidaPrimerosPasos core="legal" variante="en-linea" />
      <LegalHomeContent />
    </LegalTaskExecuteProvider>
  );
}
