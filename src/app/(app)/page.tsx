import Link from "next/link";
import { BotaoAcao } from "@/components/formulario";
import { Cartao, LinkBotao, corReceber, cn } from "@/components/ui";
import { totaisDia } from "@/lib/calculos";
import { analiseMensal, boletosUrgentes, fiadoAReceber } from "@/lib/consultas";
import { COR } from "./analises/cores";
import { Barras } from "./analises/graficos";
import { brl, dataBR, deslocarMes, hojeISO, linkWhatsApp, nomeMes, plural } from "@/lib/formato";
import { MODULOS, meuPerfil, pode } from "@/lib/permissoes";
import { exigirUsuario } from "@/lib/supabase/server";
import { alternarPagoBoleto } from "./saidas/actions";

export default async function Inicio({ searchParams }: PageProps<"/">) {
  const semAcesso = (await searchParams).sem_acesso;
  const perfil = await meuPerfil();
  const v = { vendas: pode(perfil, "vendas"), fiado: pode(perfil, "fiado"), caixa: pode(perfil, "caixa"), saidas: pode(perfil, "saidas"), produtos: pode(perfil, "produtos"), analises: pode(perfil, "analises") };
  const vazioUrg = { vencidos: { lista: [], total: 0 }, hoje: { lista: [], total: 0 }, amanha: { lista: [], total: 0 } };
  const hoje = hojeISO();
  const mes = hoje.slice(0, 7);
  const { sb } = await exigirUsuario();
  const meses = !v.analises ? [] : (await analiseMensal()).filter((m) => m.mes >= deslocarMes(hoje.slice(0, 7), -11));
  const [urg, fiado, { data: caixa }, { data: soma }, { data: resumo }] = await Promise.all([
    v.saidas ? boletosUrgentes() : vazioUrg,
    v.fiado ? fiadoAReceber() : { clientes: [], total: 0 },
    sb.from("caixa_dias").select("data, dinheiro, cartao, pix, saida, sistema, pg_fiado, sangria").eq("data", hoje).maybeSingle(),
    sb.from("v_produtos_somatoria").select("total_venda, lucro_liquido"),
    sb.from("v_caixa_resumo_mes").select("entradas, saidas, saldo").eq("mes", `${mes}-01`).maybeSingle(),
  ]);

  const tCaixa = caixa ? totaisDia(Object.fromEntries(Object.entries(caixa).map(([k, v]) => [k, k === "data" ? v : Number(v)])) as never) : null;
  const lucro = (soma ?? []).reduce((a, s) => a + Number(s.lucro_liquido), 0);
  const venda = (soma ?? []).reduce((a, s) => a + Number(s.total_venda), 0);
  const grupos = [
    { titulo: "Vencidos", g: urg.vencidos, cor: "text-red-700" },
    { titulo: "Vencem hoje", g: urg.hoje, cor: "text-red-700" },
    { titulo: "Vencem amanhã", g: urg.amanha, cor: "text-amber-800" },
  ].filter((x) => x.g.lista.length);
  const urgente = urg.vencidos.lista.length + urg.hoje.lista.length > 0;

  return (
    <>
      <h1 className="text-2xl font-bold uppercase tracking-wide lg:text-3xl">Hoje, {dataBR(hoje)}</h1>
      {typeof semAcesso === "string" && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
          Você não tem permissão para {MODULOS.find((m) => m.chave === semAcesso)?.rotulo ?? "essa aba"}{" "}(ou para alterar dados nela). Fale com a administradora.
        </p>
      )}
      {!v.caixa && pode(perfil, "caixa", "lancar") && (
        <Cartao titulo="Caixa">
          <p className="mb-3 text-sm text-stone-600">Lance o fechamento do caixa do dia.</p>
          <LinkBotao href="/caixa">Lançar caixa</LinkBotao>
        </Cartao>
      )}
      {pode(perfil, "vendas", "lancar") && <div><LinkBotao href="/vendas">Nova venda</LinkBotao></div>}
      {!Object.values(v).some(Boolean) && !pode(perfil, "caixa", "lancar") && !pode(perfil, "vendas", "lancar") && (
        <p className="rounded-md border border-stone-300 bg-white px-4 py-3 text-stone-700">Nenhuma aba liberada ainda. Peça à administradora para liberar o seu acesso.</p>
      )}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
        {v.saidas && <Cartao titulo="Boletos a pagar"
          className={cn(urgente ? "border-red-200 bg-red-50/60" : grupos.length ? "border-amber-300 bg-amber-50" : "")}
          acao={<Link href="/saidas" className="flex min-h-10 items-center text-sm text-marca-800">ver saídas ›</Link>}>
          {grupos.length === 0 ? <p className="text-sm text-stone-600">Nada vencido, nem vencendo hoje ou amanhã.</p> : (
            <div className="grid gap-3">
              {grupos.map(({ titulo, g, cor }) => (
                <div key={titulo}>
                  <p className={cn("flex justify-between text-sm font-semibold", cor)}>
                    <span>{titulo} · {plural(g.lista.length, "boleto")}</span><span className="tabular-nums">{brl(g.total)}</span>
                  </p>
                  <ul className="mt-1 divide-y divide-stone-200/70">
                    {g.lista.map((b) => (
                      <li key={b.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                        <span className="min-w-0">{b.descricao}{titulo === "Vencidos" && <span className="text-xs text-stone-600"> · {dataBR(b.vencimento)}</span>}</span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="whitespace-nowrap tabular-nums">{brl(b.valor)}</span>
                          <BotaoAcao acao={alternarPagoBoleto} campos={{ id: b.id, pago: "1" }} variante="primario">Pagar</BotaoAcao>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <a href={linkWhatsApp(null, grupos.map(({ titulo, g }) => `*${titulo}* (${brl(g.total)})\n${g.lista.map((b) => `- ${b.descricao}: ${brl(b.valor)}`).join("\n")}`).join("\n\n"))}
                target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center text-sm text-marca-800 hover:underline">Enviar esta lista pelo WhatsApp</a>
            </div>
          )}
        </Cartao>}

        {v.caixa && <Cartao titulo="Caixa de hoje" acao={<Link href="/caixa" className="flex min-h-10 items-center text-sm text-marca-800">ver caixa ›</Link>}>
          {tCaixa ? (
            <>
              <p className="text-3xl font-bold tabular-nums lg:text-4xl">{brl(tCaixa.totalDia)}</p>
              <p className="text-sm text-stone-600">entrada {brl(tCaixa.totalEntrada)} · conferência {brl(tCaixa.conferencia)}</p>
            </>
          ) : <p className="text-sm text-stone-600">Ainda não lançado.</p>}
          <div className="mt-3"><LinkBotao href={`/caixa/dia/${hoje}`} variante={tCaixa ? "secundario" : "primario"}>{tCaixa ? "Editar caixa de hoje" : "Lançar caixa de hoje"}</LinkBotao></div>
          {resumo && <p className="mt-3 text-xs text-stone-600">Saldo de {nomeMes(mes)}: {brl(resumo.saldo)}</p>}
        </Cartao>}

        {v.fiado && <Cartao titulo="Fiado a receber" acao={<Link href="/fiado" className="flex min-h-10 items-center text-sm text-marca-800">ver fiado ›</Link>}>
          <p className={cn("text-3xl font-bold tabular-nums lg:text-4xl", corReceber)}>{brl(fiado.total)}</p>
          <p className="text-sm text-stone-600">{plural(fiado.clientes.length, "cliente")} devendo, somando todos os meses</p>
          {fiado.clientes.length > 0 && (
            <ul className="mt-2 grid gap-1 text-sm">
              {fiado.clientes.slice(0, 3).map((c) => (
                <li key={c.cliente_id} className="flex justify-between">
                  <Link href={`/fiado/cliente/${c.cliente_id}`} className="text-marca-800 hover:underline">{c.nome}</Link>
                  <span className="tabular-nums">{brl(c.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Cartao>}

        {v.produtos && <Cartao titulo="Lucro estimado do estoque" acao={<Link href="/produtos?soma=1" className="flex min-h-10 items-center text-sm text-marca-800">somatória ›</Link>}>
          <p className="text-3xl font-bold tabular-nums lg:text-4xl text-emerald-700">{brl(lucro)}</p>
          <p className="text-sm text-stone-600">sobre {brl(venda)} em vendas (última compra de cada produto, já sem o imposto)</p>
        </Cartao>}
      </div>
      {v.analises && <Cartao titulo="Receita × despesas · últimos 12 meses" acao={<Link href="/analises" className="text-sm text-marca-800 hover:underline">análise completa ›</Link>}>
        <Barras altura={280} dados={meses.map((m) => ({ rotulo: `${m.mes.slice(5)}/${m.mes.slice(2, 4)}`, vendas: m.vendas, despesas: m.despesas }))}
          series={[{ chave: "vendas", nome: "Receita", cor: COR.s1 }, { chave: "despesas", nome: "Despesas", cor: COR.s2 }]} />
      </Cartao>}
    </>
  );
}
