import Link from "next/link";
import { Cartao, Kpi, Kpis, LinkBotao, SeletorMes, Titulo, Vazio } from "@/components/ui";
import { resumoCaixa, type DiaCaixa } from "@/lib/calculos";
import { brl, diaMes, hojeISO, limitesMes, mesParam, nomeMes, num } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";

export default async function CaixaPage({ searchParams }: PageProps<"/caixa">) {
  const mes = mesParam((await searchParams).mes);
  const { inicio, fim } = limitesMes(mes);
  const { sb } = await exigirUsuario();
  const { data } = await sb.from("caixa_dias")
    .select("data, abertura, dinheiro, cartao, pix, fiado, saida, sistema, pg_fiado, sangria, observacao")
    .gte("data", inicio).lte("data", fim).order("data");
  const dias = (data ?? []).map((d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, k === "data" || k === "observacao" ? v : Number(v)]))) as (DiaCaixa & { observacao: string | null })[];
  const r = resumoCaixa(dias);
  const hoje = hojeISO();

  return (
    <>
      <Titulo acao={<SeletorMes mes={mes} base="/caixa" />}>Caixa</Titulo>
      <div className="flex flex-wrap gap-2"><LinkBotao href={`/caixa/dia/${hoje}`}>Lançar caixa de hoje</LinkBotao><LinkBotao href={`/caixa/diferencas?mes=${mes}`} variante="secundario">Diferenças do caixa</LinkBotao></div>

      <Kpis>
        <Kpi rotulo="Entradas" valor={brl(r.entradas)} detalhe="vendas + fiado recebido" tom="pos" />
        <Kpi rotulo="Saídas" valor={brl(r.saidas)} tom="neg" />
        <Kpi rotulo="Saldo" valor={brl(r.saldo)} tom={r.saldo >= 0 ? "pos" : "neg"} />
        <Kpi rotulo="Sangrias" valor={brl(r.sangrias)} detalhe={`média/dia ${brl(r.mediaDia)} · ${r.linhas.length} dias`} />
      </Kpis>

      <Cartao titulo={<span>Fluxo de {nomeMes(mes)}</span>}>
        {r.linhas.length === 0 ? <Vazio>Nenhum dia lançado neste mês.</Vazio> : (
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-left text-xs text-stone-600">
                <tr>
                  <th className="py-2">Dia</th><th className="n">Dinheiro</th><th className="n">Cartão</th><th className="n">Pix</th>
                  <th className="n">Total dia</th><th className="n">Pg. fiado</th><th className="n">Saída</th><th className="n">Sangria</th>
                  <th className="n">Conferência</th><th className="n">Acumulado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {r.linhas.map((d) => (
                  <tr key={d.data} className="hover:bg-stone-50">
                    <td className="py-2"><Link href={`/caixa/dia/${d.data}`} className="text-marca-800 hover:underline">{diaMes(d.data)}</Link></td>
                    <td className="n">{num(d.dinheiro)}</td><td className="n">{num(d.cartao)}</td><td className="n">{num(d.pix)}</td>
                    <td className="n font-medium">{num(d.totalDia)}</td><td className="n">{num(d.pg_fiado)}</td>
                    <td className="n text-red-700">{num(d.saida)}</td><td className="n">{num(d.sangria)}</td>
                    <td className={`n ${Math.abs(d.conferencia) > 5 ? "text-amber-700" : "text-stone-600"}`}>{num(d.conferencia)}</td>
                    <td className="n font-medium">{num(d.acumulado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-stone-600">Total do dia = dinheiro + cartão + pix · Entrada = total do dia + fiado recebido · Conferência = total do dia − sistema.</p>
      </Cartao>
    </>
  );
}
