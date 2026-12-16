import Link from "next/link";
import { Cartao, LinkBotao } from "@/components/ui";
import { totaisDia } from "@/lib/calculos";
import { brl, dataBR, hojeISO, nomeMes, somarDias } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";

export default async function Inicio() {
  const hoje = hojeISO();
  const mes = hoje.slice(0, 7);
  const { sb } = await exigirUsuario();
  const [{ data: amanha }, { data: caixa }, { data: fiados }, { data: soma }, { data: resumo }] = await Promise.all([
    sb.from("v_boletos_amanha").select("id, descricao, valor").order("descricao"),
    sb.from("caixa_dias").select("data, dinheiro, cartao, pix, saida, sistema, pg_fiado, sangria").eq("data", hoje).maybeSingle(),
    sb.from("v_fiado_cliente_mes").select("saldo").eq("mes_referencia", `${mes}-01`),
    sb.from("v_produtos_somatoria").select("total_venda, lucro_liquido"),
    sb.from("v_caixa_resumo_mes").select("entradas, saidas, saldo").eq("mes", `${mes}-01`).maybeSingle(),
  ]);

  const totalAmanha = (amanha ?? []).reduce((a, b) => a + Number(b.valor), 0);
  const tCaixa = caixa ? totaisDia(Object.fromEntries(Object.entries(caixa).map(([k, v]) => [k, k === "data" ? v : Number(v)])) as never) : null;
  const devendo = (fiados ?? []).filter((f) => Number(f.saldo) > 0);
  const totalFiado = devendo.reduce((a, f) => a + Number(f.saldo), 0);
  const lucro = (soma ?? []).reduce((a, s) => a + Number(s.lucro_liquido), 0);
  const venda = (soma ?? []).reduce((a, s) => a + Number(s.total_venda), 0);

  return (
    <>
      <h1 className="text-xl font-bold">Hoje, {dataBR(hoje)}</h1>
      <div className="grid gap-3 sm:grid-cols-2">
        <Cartao titulo={`Boletos de amanhã (${dataBR(somarDias(hoje, 1))})`}
          className={(amanha ?? []).length ? "border-amber-300 bg-amber-50" : ""}
          acao={<Link href="/saidas" className="text-sm text-emerald-800">ver saídas ›</Link>}>
          <p className="text-2xl font-semibold tabular-nums">{brl(totalAmanha)}</p>
          {(amanha ?? []).length === 0 ? <p className="text-sm text-stone-500">Nenhum boleto vence amanhã.</p> : (
            <ul className="mt-2 grid gap-1 text-sm">
              {(amanha ?? []).map((b) => <li key={b.id} className="flex justify-between"><span>{b.descricao}</span><span className="tabular-nums">{brl(b.valor)}</span></li>)}
            </ul>
          )}
        </Cartao>

        <Cartao titulo="Caixa de hoje" acao={<Link href="/caixa" className="text-sm text-emerald-800">ver caixa ›</Link>}>
          {tCaixa ? (
            <>
              <p className="text-2xl font-semibold tabular-nums">{brl(tCaixa.totalDia)}</p>
              <p className="text-sm text-stone-500">entrada {brl(tCaixa.totalEntrada)} · conferência {brl(tCaixa.conferencia)}</p>
            </>
          ) : <p className="mb-3 text-sm text-stone-500">Ainda não lançado.</p>}
          <div className="mt-3"><LinkBotao href={`/caixa/dia/${hoje}`} variante={tCaixa ? "secundario" : "primario"}>{tCaixa ? "Editar caixa de hoje" : "Lançar caixa de hoje"}</LinkBotao></div>
          {resumo && <p className="mt-3 text-xs text-stone-500">Saldo de {nomeMes(mes)}: {brl(resumo.saldo)}</p>}
        </Cartao>

        <Cartao titulo={<span>Fiados de <span>{nomeMes(mes)}</span></span>} acao={<Link href="/fiado" className="text-sm text-emerald-800">ver fiado ›</Link>}>
          <p className="text-2xl font-semibold tabular-nums text-red-700">{brl(totalFiado)}</p>
          <p className="text-sm text-stone-500">{devendo.length} cliente(s) devendo no mês</p>
        </Cartao>

        <Cartao titulo="Lucro estimado do estoque" acao={<Link href="/produtos?soma=1" className="text-sm text-emerald-800">somatória ›</Link>}>
          <p className="text-2xl font-semibold tabular-nums text-emerald-700">{brl(lucro)}</p>
          <p className="text-sm text-stone-500">sobre {brl(venda)} em vendas (última compra de cada produto, já sem o imposto)</p>
        </Cartao>
      </div>
    </>
  );
}
