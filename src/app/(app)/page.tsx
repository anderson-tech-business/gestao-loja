import Link from "next/link";
import { BotaoAcao } from "@/components/formulario";
import { Cartao, LinkBotao, corReceber, cn } from "@/components/ui";
import { totaisDia } from "@/lib/calculos";
import { boletosUrgentes, fiadoAReceber } from "@/lib/consultas";
import { brl, dataBR, hojeISO, nomeMes, plural } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { alternarPagoBoleto } from "./saidas/actions";

export default async function Inicio() {
  const hoje = hojeISO();
  const mes = hoje.slice(0, 7);
  const { sb } = await exigirUsuario();
  const [urg, fiado, { data: caixa }, { data: soma }, { data: resumo }] = await Promise.all([
    boletosUrgentes(),
    fiadoAReceber(),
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
      <h1 className="text-xl font-bold">Hoje, {dataBR(hoje)}</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        <Cartao titulo="Boletos a pagar"
          className={cn(urgente ? "border-red-200 bg-red-50/60" : grupos.length ? "border-amber-300 bg-amber-50" : "")}
          acao={<Link href="/saidas" className="flex min-h-10 items-center text-sm text-emerald-800">ver saídas ›</Link>}>
          {grupos.length === 0 ? <p className="text-sm text-stone-500">Nada vencido, nem vencendo hoje ou amanhã.</p> : (
            <div className="grid gap-3">
              {grupos.map(({ titulo, g, cor }) => (
                <div key={titulo}>
                  <p className={cn("flex justify-between text-sm font-semibold", cor)}>
                    <span>{titulo} · {plural(g.lista.length, "boleto")}</span><span className="tabular-nums">{brl(g.total)}</span>
                  </p>
                  <ul className="mt-1 divide-y divide-stone-200/70">
                    {g.lista.map((b) => (
                      <li key={b.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                        <span className="min-w-0">{b.descricao}{titulo === "Vencidos" && <span className="text-xs text-stone-500"> · {dataBR(b.vencimento)}</span>}</span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="whitespace-nowrap tabular-nums">{brl(b.valor)}</span>
                          <BotaoAcao acao={alternarPagoBoleto} campos={{ id: b.id, pago: "1" }} variante="primario">Pagar</BotaoAcao>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Cartao>

        <Cartao titulo="Caixa de hoje" acao={<Link href="/caixa" className="flex min-h-10 items-center text-sm text-emerald-800">ver caixa ›</Link>}>
          {tCaixa ? (
            <>
              <p className="text-2xl font-semibold tabular-nums">{brl(tCaixa.totalDia)}</p>
              <p className="text-sm text-stone-500">entrada {brl(tCaixa.totalEntrada)} · conferência {brl(tCaixa.conferencia)}</p>
            </>
          ) : <p className="text-sm text-stone-500">Ainda não lançado.</p>}
          <div className="mt-3"><LinkBotao href={`/caixa/dia/${hoje}`} variante={tCaixa ? "secundario" : "primario"}>{tCaixa ? "Editar caixa de hoje" : "Lançar caixa de hoje"}</LinkBotao></div>
          {resumo && <p className="mt-3 text-xs text-stone-500">Saldo de {nomeMes(mes)}: {brl(resumo.saldo)}</p>}
        </Cartao>

        <Cartao titulo="Fiado a receber" acao={<Link href="/fiado" className="flex min-h-10 items-center text-sm text-emerald-800">ver fiado ›</Link>}>
          <p className={cn("text-2xl font-semibold tabular-nums", corReceber)}>{brl(fiado.total)}</p>
          <p className="text-sm text-stone-500">{plural(fiado.clientes.length, "cliente")} devendo, somando todos os meses</p>
          {fiado.clientes.length > 0 && (
            <ul className="mt-2 grid gap-1 text-sm">
              {fiado.clientes.slice(0, 3).map((c) => (
                <li key={c.cliente_id} className="flex justify-between">
                  <Link href={`/fiado/cliente/${c.cliente_id}`} className="text-emerald-800 hover:underline">{c.nome}</Link>
                  <span className="tabular-nums">{brl(c.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Cartao>

        <Cartao titulo="Lucro estimado do estoque" acao={<Link href="/produtos?soma=1" className="flex min-h-10 items-center text-sm text-emerald-800">somatória ›</Link>}>
          <p className="text-2xl font-semibold tabular-nums text-emerald-700">{brl(lucro)}</p>
          <p className="text-sm text-stone-500">sobre {brl(venda)} em vendas (última compra de cada produto, já sem o imposto)</p>
        </Cartao>
      </div>
    </>
  );
}
