"use client";

import { MessageCircle } from "lucide-react";
import { openAssistant } from "./events";

export function HelpAsk() {
  return (
    <div className="help-ask card">
      <div>
        <strong>¿No encontraste lo que buscabas?</strong>
        <p className="muted">El asistente responde con estas guías y con el estado real de tus pedidos. También puedes pedir una persona.</p>
      </div>
      <button type="button" className="btn btn--secondary" onClick={() => openAssistant()}><MessageCircle size={16} aria-hidden="true" /> Abrir el asistente</button>
    </div>
  );
}
