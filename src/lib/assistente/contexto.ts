import "server-only";
import { totaisDia, type DiaCaixa } from "@/lib/calculos";
import { analiseMensal, fiadoAReceber } from "@/lib/consultas";
import { hojeISO, somarDias } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { montarResumo, type DadosResumo } from "./texto";

/** Monta no servidor o resumo atualizado do negócio (nunca o banco inteiro, nunca nomes do fiado). */
export async function resumoDoNegocio(): Promise<string> {
  const { sb } = await exigirUsuario();
  const hoje = hojeISO();
  const [meses, fiado, dias, boletos, compras, margens, estoque] = await Promise.all([
    analiseMensal(),
    fiadoAReceber(),
    sb.from("caixa_dias").select("data, dinheiro, cartao, pix, sistema, abertura, fiado, saida, pg_fiado, sangria")
      .gte("data", somarDias(hoje, -14)).order("data"),
    sb.from("boletos").select("descricao, valor, vencimento").eq("pago", false).lte("vencimento", somarDias(hoje, 30)).order("vencimento").limit(200),
    sb.from("compras_produto").select("preco_compra, quantidade, produtos(nome)").gte("data", somarDias(hoje, -90)).limit(5000),
    sb.from("v_produto_ultima_compra").select("nome, margem_pct, preco_compra, preco_venda").not("margem_pct", "is", null).order("margem_pct").limit(10),
    sb.from("produtos").select("nome, estoque_atual, estoque_minimo, unidade").not("estoque_minimo", "is", null).limit(1000),
  ]);

  const gasto = new Map<string, number>();
  for (const c of (compras.data ?? []) as unknown as { preco_compra: number; quantidade: number; produtos: { nome: string } | null }[]) {
    const nome = c.produtos?.nome ?? "?";
    gasto.set(nome, (gasto.get(nome) ?? 0) + Number(c.preco_compra) * Number(c.quantidade));
  }
  const bol = (boletos.data ?? []).map((b) => ({ descricao: b.descricao, valor: Number(b.valor), vencimento: b.vencimento }));

  const dados: DadosResumo = {
    hoje,
    meses: meses.slice(-13).map((m) => ({
      mes: m.mes, vendas: m.vendas, dinheiro: m.dinheiro, cartao: m.cartao, pix: m.pix, despesas: m.despesas, lucro: m.lucro,
      margem: m.margem, fiado_vendido: m.fiado_vendido, fiado_recebido: m.fiado_recebido, compras: m.compras,
    })),
    dias: (dias.data ?? []).map((d) => {
      const c = totaisDia(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, k === "data" ? v : Number(v)])) as DiaCaixa);
      return { data: d.data, total: c.totalDia, dinheiro: Number(d.dinheiro), cartao: Number(d.cartao), pix: Number(d.pix), conferencia: c.conferencia };
    }),
    fiadoAberto: fiado.total,
    devedores: fiado.clientes.filter((c) => c.total > 0).length,
    boletosVencidos: bol.filter((b) => b.vencimento < hoje),
    boletosAVencer: bol.filter((b) => b.vencimento >= hoje),
    maisComprados: [...gasto].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([nome, valor]) => ({ nome, valor })),
    menorMargem: (margens.data ?? []).map((p) => ({ nome: p.nome, valor: Number(p.margem_pct), extra: `compra ${Number(p.preco_compra).toFixed(2)} / venda ${Number(p.preco_venda).toFixed(2)}` })),
    estoqueBaixo: (estoque.data ?? []).filter((p) => Number(p.estoque_atual ?? 0) <= Number(p.estoque_minimo))
      .slice(0, 20).map((p) => ({ nome: p.nome, valor: Number(p.estoque_atual ?? 0), extra: `${p.unidade ?? "UN"} (mínimo ${Number(p.estoque_minimo)})` })),
  };
  return montarResumo(dados);
}
