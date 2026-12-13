"use client";

import { useStore } from "@/features/store/StoreProvider";

export function SettingsForm() {
  const { currency, setCurrency, catalog } = useStore();
  const currencies = [...new Set(catalog.countries.flatMap((c) => c.currencies))];
  return (
    <div className="form">
      <label className="field">
        <span>Moneda de los precios</span>
        <select value={currency} onChange={(e) => setCurrency(e.target.value as typeof currency)}>
          {currencies.map((c) => <option key={c} value={c}>{c}{catalog.robuxLimits[c] ? "" : " (sin precios aún)"}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Idioma</span>
        <select value="es" disabled><option value="es">Español</option></select>
      </label>
    </div>
  );
}
