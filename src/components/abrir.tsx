"use client";
import { useState, type ReactNode } from "react";

/**
 * Seção recolhível. `aberto` vale só ao montar: depois quem manda é o usuário.
 * Assim, gravar algo que muda `aberto` no servidor (ex.: a 1ª compra) não fecha o painel e a mensagem de sucesso continua visível.
 */
export function Abrir({ rotulo, children, aberto = false }: { rotulo: string; children: ReactNode; aberto?: boolean }) {
  const [open, setOpen] = useState(aberto);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group rounded-xl border border-stone-200 bg-white shadow-sm">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-medium text-marca-800">
        {rotulo}<span className="text-stone-400 transition group-open:rotate-45">+</span>
      </summary>
      <div className="border-t border-stone-100 p-4">{children}</div>
    </details>
  );
}
