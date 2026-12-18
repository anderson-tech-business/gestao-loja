import Link from "next/link";
import { BotaoAcao } from "@/components/formulario";
import { Cartao, Titulo, Vazio, Voltar, cn, inputCls } from "@/components/ui";
import { descreverMudanca, TABELAS } from "@/lib/historico";
import { FUSO, texto } from "@/lib/formato";
import { exigirAdmin } from "@/lib/permissoes";
import { desfazer } from "./actions";

export const metadata = { title: "Histórico — Gestão da Loja" };
const LIMITE = 100;

type Linha = { id: number; quando: string; user_id: string | null; tabela: string; registro: string; acao: "criou" | "alterou" | "excluiu"; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null; desfeito_em: string | null };

export default async function HistoricoPage({ searchParams }: PageProps<"/historico">) {
  const { sb } = await exigirAdmin();
  const sp = await searchParams;
  const tabela = texto(sp.tabela) in TABELAS ? texto(sp.tabela) : "";
  const excluidos = texto(sp.excluidos) === "1";
  const antes = Math.floor(Number(texto(sp.antes))) || 0;
  let consulta = sb.from("historico").select("*").order("id", { ascending: false }).limit(LIMITE + 1);
  if (tabela) consulta = consulta.eq("tabela", tabela);
  if (excluidos) consulta = consulta.eq("acao", "excluiu");
  if (antes > 0) consulta = consulta.lt("id", antes);
  const [{ data }, { data: perfis }] = await Promise.all([consulta.returns<Linha[]>(), sb.from("perfis").select("user_id, nome, email")]);
  const linhas = (data ?? []).slice(0, LIMITE);
  const quem = new Map((perfis ?? []).map((p) => [p.user_id, p.nome || p.email]));
  const quando = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });
  const url = (e: Record<string, string>) => `/historico?${new URLSearchParams(Object.fromEntries(Object.entries({ tabela, excluidos: excluidos ? "1" : "", ...e }).filter(([, v]) => v)))}`;

  return (
    <>
      <Titulo acao={<Voltar href="/perfil" />}>Histórico de alterações</Titulo>
      <div className="flex flex-wrap items-center gap-2">
        <form action="/historico" className="flex gap-2">
          {excluidos && <input type="hidden" name="excluidos" value="1" />}
          <select key={tabela} name="tabela" defaultValue={tabela} aria-label="O que foi alterado" className={cn(inputCls, "w-52")}>
            <option value="">Tudo</option>
            {Object.entries(TABELAS).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
          </select>
          <button className="min-h-10 rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Filtrar</button>
        </form>
        <Link href={url({ excluidos: excluidos ? "" : "1" })} className={cn("flex min-h-10 items-center rounded-lg border px-4 text-sm font-medium", excluidos ? "border-grafite-900 bg-grafite-900 text-white" : "border-stone-300 bg-white")}>Lixeira (só excluídos)</Link>
      </div>
      <Cartao titulo={excluidos ? "Excluídos" : "Quem mudou o quê"}>
        {linhas.length === 0 ? <Vazio>Nada registrado ainda.</Vazio> : (
          <ul className="divide-y divide-stone-200 text-sm">
            {linhas.map((h) => {
              const d = descreverMudanca(h);
              return (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p><b>{quem.get(h.user_id ?? "") ?? "Usuário removido"}</b> <span className={h.acao === "excluiu" ? "text-red-700" : undefined}>{h.acao}</span> {TABELAS[h.tabela]?.toLowerCase() ?? h.tabela}{d.titulo && <>: <span className="font-medium">{d.titulo}</span></>}</p>
                    {d.mudancas.length > 0 && <p className="break-words text-xs text-stone-700">{d.mudancas.join(" · ")}</p>}
                    <p className="text-xs text-stone-600">{quando.format(new Date(h.quando))}</p>
                  </div>
                  {h.desfeito_em ? <span className="text-xs text-stone-600">desfeito em {quando.format(new Date(h.desfeito_em))}</span>
                    : d.desfazivel && <BotaoAcao acao={desfazer} campos={{ id: h.id }} confirmar={h.acao === "excluiu" ? "Recuperar este registro?" : h.acao === "criou" ? "Desfazer vai excluir este registro. Continuar?" : "Voltar aos valores de antes?"}>{h.acao === "excluiu" ? "Recuperar" : "Desfazer"}</BotaoAcao>}
                </li>
              );
            })}
          </ul>
        )}
        {(data?.length ?? 0) > LIMITE && <Link href={url({ antes: String(linhas[LIMITE - 1].id) })} className="mt-2 inline-flex min-h-11 items-center text-sm text-marca-800">ver mais antigos ›</Link>}
        <p className="mt-3 text-xs text-stone-600">Guarda um ano de alterações feitas pelo sistema. Vendas não são desfeitas aqui: cancele a venda na própria tela.</p>
      </Cartao>
    </>
  );
}
