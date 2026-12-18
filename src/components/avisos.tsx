"use client";

import { useEffect, useState } from "react";

const EVENTO = "loja:aviso";

/** Mostra uma confirmação fora da lista: continua na tela mesmo se o item que a gerou sumir. */
export function avisar(texto: string) {
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: texto }));
}

/** Área fixa das confirmações; fica uma vez só, no layout do sistema. */
export function Avisos() {
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  useEffect(() => {
    const receber = (e: Event) => setAviso((a) => ({ texto: (e as CustomEvent<string>).detail, n: (a?.n ?? 0) + 1 }));
    window.addEventListener(EVENTO, receber);
    return () => window.removeEventListener(EVENTO, receber);
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-40 z-30 flex justify-center sm:bottom-24">
      {aviso && (
        <p key={aviso.n} className="pointer-events-auto flex items-center gap-3 rounded-lg bg-grafite-900 px-4 py-3 text-sm font-medium text-white shadow-lg">
          <span><span aria-hidden>✓ </span>{aviso.texto}</span>
          <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(null)} className="min-h-8 min-w-8 text-lg leading-none">×</button>
        </p>
      )}
    </div>
  );
}
