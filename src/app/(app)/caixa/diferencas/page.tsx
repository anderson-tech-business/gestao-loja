import Link from "next/link";
import { Cartao, Kpi, Kpis, SeletorMes, Titulo, Vazio, Voltar } from "@/components/ui";
import { diferencasCaixa } from "@/lib/calculos";
import { brl, dataBR, deslocarMes, limitesMes, mesParam, nomeMes, plural } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";

export const metadata = { title: "Diferenças do caixa — Gestão da Loja" };

export default async function DiferencasPage({ searchParams }: PageProps<"/caixa/diferencas">) {
  const mes = mesParam((await searchParams).mes);
  const { sb } = await exigirUsuario();
  const inicio = deslocarMes(mes, -2);
  const { data } = await sb.from("caixa_dias").select("data, total_dia, sistema, observacao")
    .gte("data", limitesMes(inicio).inicio).lte("data", limitesMes(mes).fim).order("data", { ascending: false });
  const r = diferencasCaixa((data ?? []).map((d) => ({
    data: String(d.data), contado: Number(d.total_dia), sistema: Number(d.sistema), observacao: d.observacao as string | null,
    conferencia: Math.round((Number(d.total_dia) - Number(d.sistema)) * 100) / 100,
  })));

  return (
    <>
      <Titulo acao={<span className="flex flex-wrap items-center gap-2"><SeletorMes mes={mes} base="/caixa/diferencas" /><Voltar href={`/caixa?mes=${mes}`} /></span>}>Diferenças do caixa</Titulo>
      <p className="text-sm text-stone-700">Dias em que dinheiro + cartão + Pix não bateram com o sistema por mais de R$ 5,00, de {nomeMes(inicio).toLowerCase()} a {nomeMes(mes).toLowerCase()}.</p>
      <Kpis>
        <Kpi rotulo="Dias com diferença" valor={`${r.lista.length} de ${r.conferidos}`} detalhe="só dias com o valor do sistema" tom={r.lista.length ? "alerta" : "pos"} />
        <Kpi rotulo="Faltou" valor={brl(r.falta)} tom={r.falta > 0 ? "neg" : undefined} />
        <Kpi rotulo="Sobrou" valor={brl(r.sobra)} />
        <Kpi rotulo="No período" valor={brl(r.sobra - r.falta)} detalhe="sobras − faltas" />
      </Kpis>
      {r.lista.length === 0 ? <Cartao><Vazio>{r.conferidos ? "Nenhuma diferença maior que R$ 5,00." : "Nenhum dia com o valor do sistema preenchido."}</Vazio></Cartao> : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Cartao titulo="Dia a dia" className="min-w-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-stone-600"><tr><th className="py-2">Dia</th><th className="n">Contado</th><th className="n">Sistema</th><th className="n">Diferença</th></tr></thead>
                <tbody className="divide-y divide-stone-100">
                  {r.lista.map((d) => (
                    <tr key={d.data}>
                      <td className="py-2"><Link href={`/caixa/dia/${d.data}`} className="text-marca-800 hover:underline">{dataBR(d.data)}</Link>{d.observacao && <span className="block text-xs text-stone-600">{d.observacao}</span>}</td>
                      <td className="n">{brl(d.contado)}</td><td className="n">{brl(d.sistema)}</td>
                      <td className={`n whitespace-nowrap font-medium ${d.conferencia < 0 ? "text-red-700" : "text-amber-800"}`}>{d.conferencia < 0 ? "faltou " : "sobrou "}{brl(Math.abs(d.conferencia))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Cartao>
          <Cartao titulo="Por dia da semana">
            <ul className="divide-y divide-stone-100 text-sm">
              {r.porDiaSemana.filter((d) => d.dias > 0).map((d) => (
                <li key={d.nome} className="flex justify-between py-2"><span>{d.nome} <span className="text-stone-600">· {plural(d.dias, "dia")}</span></span><span className="tabular-nums">{brl(d.total)}</span></li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-stone-600">Soma das diferenças, para mais ou para menos. Um dia que sempre erra costuma ter a mesma causa.</p>
          </Cartao>
        </div>
      )}
    </>
  );
}
