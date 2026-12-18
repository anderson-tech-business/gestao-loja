"use client";

export function BotaoImprimir() {
  return <button type="button" onClick={() => window.print()} className="min-h-11 rounded-lg bg-marca-700 px-4 text-sm font-medium text-white hover:bg-marca-800">Imprimir</button>;
}
