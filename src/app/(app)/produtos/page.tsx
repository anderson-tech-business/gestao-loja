import Link from "next/link";
import { Abrir, Cartao, Kpi, Kpis, LinkBotao, Titulo, Vazio, inputCls } from "@/components/ui";
import { brl, custo, dataBR, dec, hojeISO, num, plural, somarDias, texto } from "@/lib/formato";
import { padraoBusca } from "@/lib/normalizar";
import { exigirUsuario } from "@/lib/supabase/server";
import { FormAliquota, FormNovoProduto } from "./forms";
import { ImportarNota } from "./importar-nota";
import { meuPerfil, pode } from "@/lib/permissoes";

const LIMITE = 150;
const DIAS_RECENTES = 7;
const COLS_LISTA = "produto_id, nome, categoria, data, preco_compra, preco_venda, quantidade, lucro_liquido_unit, margem_pct, dias_ultimo_intervalo, media_dias_entre_compras";
type LinhaProduto = { produto_id: number; nome: string; categoria: string; data: string | null; preco_compra: number; preco_venda: number; quantidade: number; lucro_liquido_unit: number; margem_pct: number; dias_ultimo_intervalo: number | null; media_dias_entre_compras: number | null };

const ORDENS = {
  recentes: { rotulo: "Compras mais recentes", col: "data", asc: false },
  nome: { rotulo: "Nome (A–Z)", col: "nome", asc: true },
  margem: { rotulo: "Menor margem primeiro", col: "margem_pct", asc: true },
  parados: { rotulo: "Mais tempo sem comprar", col: "data", asc: true },
} as const;
type Ordem = keyof typeof ORDENS;

export default async function ProdutosPage({ searchParams }: PageProps<"/produtos">) {
  const sp = await searchParams;
  const q = texto(sp.q);
  const cat = Number(texto(sp.cat)) || 0;
  const soma = texto(sp.soma) === "1";
  const ordem: Ordem = (texto(sp.ordem) in ORDENS ? texto(sp.ordem) : "recentes") as Ordem;
  const o = ORDENS[ordem];
  const { sb } = await exigirUsuario();

  let consulta = sb.from("v_produto_ultima_compra")
    .select(COLS_LISTA, { count: "exact" })
    .order(o.col, { ascending: o.asc, nullsFirst: false }).order("nome").limit(LIMITE);
  if (q) consulta = consulta.ilike("nome_normalizado", padraoBusca(q));
  if (cat) consulta = consulta.eq("categoria_id", cat);

  // Lançados nos últimos dias (produto novo ou compra digitada agora, mesmo com data antiga):
  // a lista principal ordena pela DATA da compra e mostra só 150, então eles podiam sumir dela.
  const desde = `${somarDias(hojeISO(), -DIAS_RECENTES)}T00:00:00-03:00`;
  const recentes = async (): Promise<LinhaProduto[]> => {
    if (q || cat || soma) return [];
    const [novos, compras] = await Promise.all([
      sb.from("produtos").select("id").gte("criado_em", desde).order("criado_em", { ascending: false }).limit(30),
      sb.from("compras_produto").select("produto_id").gte("criado_em", desde).order("criado_em", { ascending: false }).limit(60),
    ]);
    const ids = [...new Set([...(novos.data ?? []).map((r) => r.id as number), ...(compras.data ?? []).map((r) => r.produto_id as number)])].slice(0, 30);
    if (!ids.length) return [];
    const { data } = await sb.from("v_produto_ultima_compra").select(COLS_LISTA).in("produto_id", ids).returns<LinhaProduto[]>();
    const ordem = new Map(ids.map((id, i) => [id, i]));
    return (data ?? []).sort((a, b) => (ordem.get(a.produto_id) ?? 0) - (ordem.get(b.produto_id) ?? 0));
  };

  const perfil = await meuPerfil();
  const podeEditar = pode(perfil, "produtos", "editar");
  const [{ data: produtos, count }, { data: categorias }, somatoria, { data: cfg }, lancados] = await Promise.all([
    consulta.returns<LinhaProduto[]>(),
    sb.from("categorias").select("id, nome").order("nome"),
    soma ? sb.from("v_produtos_somatoria").select("*").order("total_venda", { ascending: false }) : null,
    sb.from("configuracoes").select("valor").eq("chave", "aliquota_imposto").maybeSingle(),
    recentes(),
  ]);
  const aliquota = Number(cfg?.valor ?? 0.08);
  const linhasSoma = (somatoria?.data ?? []).filter((s) => !cat || s.categoria_id === cat);
  const t = linhasSoma.reduce((a, s) => ({ c: a.c + Number(s.total_compra), v: a.v + Number(s.total_venda), i: a.i + Number(s.imposto), l: a.l + Number(s.lucro_liquido) }), { c: 0, v: 0, i: 0, l: 0 });
  const maxVenda = Math.max(1, ...linhasSoma.map((s) => Number(s.total_venda)));
  const params = (extra: Record<string, string>) => `/produtos?${new URLSearchParams({ ...(q && { q }), ...(cat && { cat: String(cat) }), ...(ordem !== "recentes" && { ordem }), ...extra })}`;

  return (
    <>
      <Titulo acao={<span className="flex flex-wrap gap-2"><LinkBotao href="/produtos/estoque" variante="secundario">Estoque e reposição</LinkBotao><Link href={soma ? params({}) : params({ soma: "1" })} className="flex min-h-10 items-center rounded-lg border border-stone-300 bg-white px-3 text-sm">{soma ? "Ocultar somatória" : "Somatória por categoria"}</Link></span>}>Produtos</Titulo>

      <form action="/produtos" className="grid gap-2 sm:grid-cols-[1fr_200px_200px_auto]">
        <input name="q" defaultValue={q} placeholder="Buscar produto (ex.: luva 3/4)" className={inputCls} aria-label="Buscar produto" />
        <select name="cat" defaultValue={cat || ""} className={inputCls} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {(categorias ?? []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
        <select name="ordem" defaultValue={ordem} className={inputCls} aria-label="Ordenar por">
          {Object.entries(ORDENS).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}
        </select>
        {soma && <input type="hidden" name="soma" value="1" />}
        <button className="min-h-10 rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Filtrar</button>
      </form>

      {soma && (
        <Cartao titulo="Somatória pela última compra de cada produto">
          <p className="mb-3 text-xs text-stone-600">Compra × quantidade e venda × quantidade da compra mais recente. Lucro líquido já desconta {dec(aliquota * 100)}% de imposto sobre a venda.</p>
          <Kpis>
            <Kpi rotulo="Total de compra" valor={brl(t.c)} />
            <Kpi rotulo="Total de venda" valor={brl(t.v)} />
            <Kpi rotulo={`Imposto ${dec(aliquota * 100)}%`} valor={brl(t.i)} />
            <Kpi rotulo="Lucro líquido" valor={brl(t.l)} detalhe={`margem ${t.v ? dec((t.l / t.v) * 100) : "0"}%`} tom="pos" />
          </Kpis>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-stone-600"><tr><th className="py-2">Categoria</th><th className="n">Produtos</th><th className="n">Compra</th><th className="n">Venda</th><th className="n">Lucro líq.</th><th className="w-1/4" /></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {linhasSoma.map((s) => (
                  <tr key={s.categoria_id}>
                    <td className="py-2"><Link href={params({ cat: String(s.categoria_id), soma: "1" })} className="hover:underline">{s.categoria}</Link></td>
                    <td className="n">{s.produtos}</td><td className="n">{num(s.total_compra)}</td><td className="n">{num(s.total_venda)}</td>
                    <td className={`n ${Number(s.lucro_liquido) < 0 ? "text-red-700" : "text-emerald-700"}`}>{num(s.lucro_liquido)}</td>
                    <td className="pl-2"><div className="h-2 rounded bg-marca-500" style={{ width: `${(Number(s.total_venda) / maxVenda) * 100}%` }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 max-w-xs"><FormAliquota atual={aliquota} /></div>
        </Cartao>
      )}

      {podeEditar && (
        <Abrir rotulo="+ Importar nota de compra (foto, PDF ou XML)">
          <ImportarNota categorias={categorias ?? []} podeBoleto={pode(perfil, "saidas", "editar")} hoje={hojeISO()} />
        </Abrir>
      )}
      <Abrir rotulo="+ Novo produto"><FormNovoProduto categorias={categorias ?? []} categoriaAtual={cat || undefined} hoje={hojeISO()} /></Abrir>

      {lancados.length > 0 && (
        <Cartao titulo={`Lançados nos últimos ${DIAS_RECENTES} dias (${lancados.length})`}>
          <p className="mb-2 text-xs text-stone-600">Produtos cadastrados ou com compra digitada nesta semana, mesmo que a data da compra seja antiga.</p>
          <ul className="divide-y divide-stone-100">
            {lancados.map((p) => <ItemProduto key={p.produto_id} p={p} />)}
          </ul>
        </Cartao>
      )}

      <Cartao titulo={`${plural(count ?? 0, "produto")}${(count ?? 0) > LIMITE ? ` — mostrando ${LIMITE}, refine a busca` : ""}`}>
        {(produtos ?? []).length === 0 ? <Vazio>Nenhum produto encontrado.</Vazio> : (
          <ul className="divide-y divide-stone-100">
            {(produtos ?? []).map((p) => (
              <ItemProduto key={p.produto_id} p={p} />
            ))}
          </ul>
        )}
      </Cartao>
    </>
  );
}

function ItemProduto({ p }: { p: LinhaProduto }) {
  return (
    <li>
      <Link href={`/produtos/${p.produto_id}`} className="-mx-2 grid gap-1 rounded-lg px-2 py-2.5 text-sm hover:bg-stone-50 sm:grid-cols-[1fr_auto]">
        <span>
          <span className="font-medium">{p.nome}</span>
          <span className="block text-xs text-stone-600">{p.categoria}{p.data && ` · última compra ${dataBR(p.data)}`}
            {p.dias_ultimo_intervalo != null && ` · ${p.dias_ultimo_intervalo} dias desde a anterior`}
            {p.media_dias_entre_compras != null && ` · média ${dec(p.media_dias_entre_compras)} dias`}</span>
        </span>
        {p.data ? (
          <span className="flex gap-3 text-xs tabular-nums sm:text-right">
            <span>compra <b>{custo(p.preco_compra)}</b></span>
            <span>venda <b>{num(p.preco_venda)}</b></span>
            <span className={Number(p.lucro_liquido_unit) < 0 ? "text-red-700" : "text-emerald-700"}>lucro <b>{num(p.lucro_liquido_unit)}</b> ({dec(p.margem_pct)}%)</span>
          </span>
        ) : <span className="text-xs text-stone-400">sem compras</span>}
      </Link>
    </li>
  );
}
