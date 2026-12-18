"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/components/ui";

export type MensagemChat = { id: number | string; papel: "user" | "assistant"; conteudo: string; provedor?: string | null; modelo?: string | null };

const SUGESTOES = [
  "Como foram as vendas deste mês comparadas ao mês passado?",
  "Quais boletos vencem nos próximos 7 dias?",
  "Quais produtos estão com a margem mais baixa?",
  "O caixa bateu com o sistema nos últimos dias?",
];

/** Conversa com o assistente: envia a pergunta e mostra a resposta chegando aos poucos. */
export function Chat({ conversaId, iniciais }: { conversaId: string | null; iniciais: MensagemChat[] }) {
  const router = useRouter();
  const [msgs, setMsgs] = useState<MensagemChat[]>(iniciais);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const fimRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(conversaId);

  useEffect(() => { fimRef.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  async function enviar(pergunta: string) {
    const t = pergunta.trim();
    if (!t || enviando) return;
    setErro(""); setTexto(""); setEnviando(true);
    const temp = `r${Date.now()}`;
    setMsgs((m) => [...m, { id: `u${Date.now()}`, papel: "user", conteudo: t }, { id: temp, papel: "assistant", conteudo: "" }]);
    try {
      const r = await fetch("/api/assistente", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversa_id: idRef.current, texto: t }) });
      const novaId = r.headers.get("X-Conversa-Id");
      if (!r.ok || !r.body) {
        const msg = (await r.text().catch(() => "")) || "Assistente indisponível agora, tente em alguns minutos.";
        setMsgs((m) => m.filter((x) => x.id !== temp));
        setErro(msg.startsWith("{") ? "Não foi possível enviar. Tente de novo." : msg);
      } else {
        const modelo = decodeURIComponent(r.headers.get("X-Modelo") ?? "");
        const leitor = r.body.getReader();
        const dec = new TextDecoder();
        for (;;) {
          const { value, done } = await leitor.read();
          if (done) break;
          const pedaco = dec.decode(value, { stream: true });
          setMsgs((m) => m.map((x) => (x.id === temp ? { ...x, conteudo: x.conteudo + pedaco, modelo } : x)));
        }
      }
      if (novaId && novaId !== idRef.current) {
        idRef.current = novaId;
        router.replace(`/assistente?c=${novaId}`, { scroll: false });
      }
      router.refresh();
    } catch {
      setMsgs((m) => m.filter((x) => x.id !== temp));
      setErro("Falha de conexão. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="grid min-h-0 grid-rows-[1fr_auto] gap-3">
      <div className="grid content-start gap-4 overflow-y-auto pr-1" aria-live="polite">
        {!msgs.length && (
          <div className="grid gap-3 py-6">
            <p className="text-stone-700">Pergunte sobre vendas, caixa, boletos, fiado, margens ou estoque. As respostas usam os números do sistema.</p>
            <div className="flex flex-wrap gap-2">
              {SUGESTOES.map((s) => (
                <button key={s} type="button" onClick={() => enviar(s)} className="rounded-full border border-stone-300 bg-white px-4 py-2 text-left text-sm hover:bg-stone-50">{s}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={cn("max-w-[48rem]", m.papel === "user" ? "justify-self-end" : "justify-self-start")}>
            <div className={cn("rounded-2xl px-4 py-3", m.papel === "user" ? "bg-grafite-900 text-white" : "border border-stone-200 bg-stone-50")}>
              {m.papel === "user" ? <p className="whitespace-pre-wrap">{m.conteudo}</p> : m.conteudo ? (
                <div className="md-resposta"><Markdown remarkPlugins={[remarkGfm]}>{m.conteudo}</Markdown></div>
              ) : <p className="text-stone-500">Pensando…</p>}
            </div>
            {m.papel === "assistant" && m.modelo && <p className="mt-1 text-xs text-stone-500">{m.provedor ? `${m.provedor} · ${m.modelo}` : m.modelo}</p>}
          </div>
        ))}
        <div ref={fimRef} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void enviar(texto); }} className="grid gap-2 border-t border-stone-100 pt-3">
        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <div className="flex gap-2">
          <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={2} maxLength={4000} placeholder="Escreva sua pergunta…" aria-label="Pergunta"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void enviar(texto); } }}
            className="min-h-14 flex-1 resize-none rounded-lg border border-stone-300 bg-white px-3 py-2 focus:border-marca-600 focus:outline-none focus:ring-2 focus:ring-marca-200" />
          <button disabled={enviando || !texto.trim()} className="min-h-14 rounded-lg bg-marca-700 px-5 font-semibold text-white hover:bg-marca-800 disabled:opacity-50">
            {enviando ? "…" : "Enviar"}
          </button>
        </div>
        <p className="text-xs text-stone-500">Enter envia; Shift+Enter quebra a linha. O assistente pode errar: confira os números importantes nas telas do sistema.</p>
      </form>
    </div>
  );
}
