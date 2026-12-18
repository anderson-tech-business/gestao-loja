import Link from "next/link";
import { BotaoAcao, Enviar, Formulario } from "@/components/formulario";
import { Cartao, Kpi, Kpis, Titulo, Vazio, Voltar, cn, corReceber, inputCls } from "@/components/ui";
import { soma } from "@/lib/calculos";
import { brl, dataBR, diasEntre, hojeISO, linkWhatsApp, mensagemCobranca, nomeMes, plural, telefoneBR, texto } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { marcarCobrado, salvarContato } from "../actions";

export const metadata = { title: "Cobrança — Gestão da Loja" };

type Linha = { cliente_id: number; nome: string; telefone: string | null; limite_fiado: number | null; ultima_cobranca: string | null; total: number; desde: string | null; ultimo_movimento: string | null };
const FILTROS = [[0, "Todos"], [30, "Parados há 30 dias"], [60, "60 dias"], [90, "90 dias"]] as const;

export default async function CobrancaPage({ searchParams }: PageProps<"/fiado/cobranca">) {
  const dias = Number(texto((await searchParams).dias)) || 0;
  const hoje = hojeISO();
  const { sb } = await exigirUsuario();
  const { data } = await sb.from("v_cobranca").select("*").order("ultimo_movimento").order("total", { ascending: false }).returns<Linha[]>();
  const parado = (l: Linha) => (l.ultimo_movimento ? diasEntre(l.ultimo_movimento, hoje) : 0);
  const linhas = (data ?? []).filter((l) => parado(l) >= dias);

  return (
    <>
      <Titulo acao={<Voltar href="/fiado" />}>Cobrança</Titulo>
      <nav aria-label="Filtro" className="flex flex-wrap gap-2">
        {FILTROS.map(([d, r]) => (
          <Link key={d} href={`/fiado/cobranca${d ? `?dias=${d}` : ""}`} aria-current={d === dias ? "page" : undefined}
            className={cn("flex min-h-10 items-center rounded-lg border px-4 text-sm font-medium", d === dias ? "border-grafite-900 bg-grafite-900 text-white" : "border-stone-300 bg-white")}>{r}</Link>
        ))}
      </nav>
      <Kpis>
        <Kpi rotulo="A receber" valor={brl(soma(linhas, (l) => Number(l.total)))} detalhe={plural(linhas.length, "cliente")} tom="receber" />
        <Kpi rotulo="Sem telefone" valor={linhas.filter((l) => !l.telefone).length} detalhe="cadastre para cobrar com um toque" />
      </Kpis>
      <Cartao titulo="Quem está há mais tempo sem comprar nem pagar">
        {linhas.length === 0 ? <Vazio>Ninguém nesta situação.</Vazio> : (
          <ul className="divide-y divide-stone-200">
            {linhas.map((l) => (
              <li key={l.cliente_id} className="grid gap-2 py-3 text-sm lg:grid-cols-[1fr_auto] lg:items-center">
                <div>
                  <p className="flex flex-wrap items-baseline gap-x-2"><Link href={`/fiado/cliente/${l.cliente_id}`} className="font-medium text-marca-800 hover:underline">{l.nome}</Link>
                    <b className={cn("tabular-nums", corReceber)}>{brl(l.total)}</b></p>
                  <p className="text-xs text-stone-600">
                    {l.desde && `deve desde ${nomeMes(l.desde).toLowerCase()} · `}{parado(l) > 0 ? `parado há ${plural(parado(l), "dia")}` : "movimentou hoje"}
                    {l.telefone && ` · ${telefoneBR(l.telefone)}`}{l.ultima_cobranca && ` · cobrado em ${dataBR(l.ultima_cobranca)}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!l.telefone && (
                    <Formulario acao={salvarContato} emAviso className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={l.cliente_id} />
                      <input name="telefone" type="tel" required placeholder="(84) 99999-0000" aria-label={`Telefone de ${l.nome}`} className={cn(inputCls, "w-40")} />
                      <Enviar variante="secundario">Salvar</Enviar>
                    </Formulario>
                  )}
                  <a href={linkWhatsApp(l.telefone, mensagemCobranca(l.nome, Number(l.total), l.desde))} target="_blank" rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center rounded-lg bg-marca-700 px-4 font-medium text-white hover:bg-marca-800">WhatsApp</a>
                  <BotaoAcao acao={marcarCobrado} campos={{ id: l.cliente_id }}>Marquei como cobrado</BotaoAcao>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-stone-600">O botão abre o WhatsApp com a mensagem pronta; quem envia é você. Sem telefone cadastrado, escolha o contato lá.</p>
      </Cartao>
    </>
  );
}
