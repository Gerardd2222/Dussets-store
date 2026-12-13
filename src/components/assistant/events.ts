"use client";

/** Abre el asistente desde cualquier parte, opcionalmente con una pregunta escrita. */
export function openAssistant(question?: string) {
  window.dispatchEvent(new CustomEvent("ds:assistant", { detail: { question } }));
}
