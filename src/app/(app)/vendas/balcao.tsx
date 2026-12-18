"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Campo, cn, inputCls } from "@/components/ui";
import { faltaPagar, totaisVenda, totalItem } from "@/lib/calculos";
import { brl, lerValor, num, qtd } from "@/lib/formato";
import { buscarClientes, buscarProdutos, registrarVenda, type ProdutoVenda } from "./actions";

type Item = { chave: string; produto_id: number | null; descricao: string; unidade: string; quantidade: string; preco: string; estoque: number | null };
const FORMAS = [["dinheiro", "Dinheiro"], ["cartao", "Cartão"], ["pix", "Pix"], ["fiado", "Fiado"]] as const;
type Forma = (typeof FORMAS)[number][0];
const SEM_VALORES: Record<Forma, string> = { dinheiro: "", cartao: "", pix: "", fiado: "" };

export function Balcao({ podeLiberarLimite }: { podeLiberarLimite: boolean }) {
  const [itens, setItens] = useState<Item[]>([]);
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<ProdutoVenda[] | null>(null);
  const [desconto, setDesconto] = useState("");
  const [forma, setForma] = useState<Forma | "dividir">("dinheiro");
  const [partes, setPartes] = useState(SEM_VALORES);
  const [recebido, setRecebido] = useState("");
  const [cliente, setCliente] = useState("");
  const [clientes, setClientes] = useState<{ id: number; nome: string }[]>([]);
  const [observacao, setObservacao] = useState("");
  const [liberar, setLiberar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [feita, setFeita] = useState<{ id: number; total: number; troco: number } | null>(null);
  const [gravando, gravar] = useTransition();
  const campoBusca = useRef<HTMLInputElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pedido = useRef(0); // só a busca mais recente aparece
  // A chave fica a mesma até a venda ser gravada: repetir o clique ou a conexão cair não vende duas vezes.
  const chave = useRef<string | null>(null);

  const lidos = itens.map((i) => ({ quantidade: lerValor(i.quantidade) ?? 0, preco: lerValor(i.preco) ?? 0 }));
  const valorDesconto = lerValor(desconto) ?? 0;
  const { subtotal, total } = totaisVenda(lidos, valorDesconto);
  const pagos = Object.fromEntries(FORMAS.map(([f]) => [f, forma === "dividir" ? (lerValor(partes[f]) ?? 0) : forma === f ? total : 0])) as Record<Forma, number>;
  const falta = faltaPagar(total, Object.values(pagos));
  const troco = recebido && pagos.dinheiro > 0 ? -faltaPagar(pagos.dinheiro, [lerValor(recebido) ?? 0]) : 0;
  const problema = !itens.length ? "Adicione um item para vender."
    : lidos.some((i) => i.quantidade <= 0) ? "Confira as quantidades."
    : itens.some((i, n) => lerValor(i.preco) === null || lidos[n].preco < 0) ? "Informe o preço de todos os itens."
    : itens.some((i) => !i.descricao.trim()) ? "Dê um nome ao item avulso."
    : valorDesconto < 0 || total <= 0 ? "O total precisa ser maior que zero."
    : falta > 0 ? `Falta distribuir ${brl(falta)} entre as formas de pagamento.`
    : falta < 0 ? `O pagamento passou ${brl(-falta)} do total.`
    : pagos.fiado > 0 && !cliente.trim() ? "Escreva o nome do cliente do fiado."
    : troco < 0 ? `Faltam ${brl(-troco)} no dinheiro recebido.` : null;

  async function procurar(termo: string) {
    const meu = ++pedido.current;
    if (!termo.trim()) { setAchados(null); return []; }
    const r = await buscarProdutos(termo).catch(() => null);
    if (meu !== pedido.current) return [];
    if (!r) { setErro("Não consegui buscar agora. Confira a internet e tente de novo."); return []; }
    setAchados(r);
    return r;
  }
  function digitar(termo: string) {
    setBusca(termo); setErro(null);
    clearTimeout(espera.current);
    espera.current = setTimeout(() => procurar(termo), 250);
  }
  function adicionar(p: ProdutoVenda | null) {
    const nome = p?.nome ?? busca.trim();
    setFeita(null); setErro(null);
    setItens((l) => {
      const igual = p ? l.find((i) => i.produto_id === p.id) : undefined;
      if (igual) return l.map((i) => (i === igual ? { ...i, quantidade: qtd((lerValor(i.quantidade) ?? 0) + 1) } : i));
      return [...l, { chave: crypto.randomUUID(), produto_id: p?.id ?? null, descricao: nome, unidade: p?.unidade ?? "UN", quantidade: "1", preco: p && p.preco > 0 ? num(p.preco) : "", estoque: p?.estoque ?? null }];
    });
    pedido.current++;
    clearTimeout(espera.current);
    setBusca(""); setAchados(null);
    campoBusca.current?.focus();
  }
  const mudar = (k: string, campos: Partial<Item>) => setItens((l) => l.map((i) => (i.chave === k ? { ...i, ...campos } : i)));
  function limpar() {
    setItens([]); setDesconto(""); setForma("dinheiro"); setPartes(SEM_VALORES); setRecebido(""); setCliente(""); setObservacao(""); setLiberar(false); setErro(null);
    chave.current = null;
  }
  function finalizar() {
    if (problema) { setErro(problema); return; }
    setErro(null);
    chave.current ??= crypto.randomUUID();
    const identificacao = chave.current;
    gravar(async () => {
      const r = await registrarVenda({
        chave: identificacao, desconto: valorDesconto, ...pagos, cliente_nome: cliente, observacao, liberar_limite: liberar,
        itens: itens.map((i, n) => ({ produto_id: i.produto_id, descricao: i.descricao, quantidade: Math.round(lidos[n].quantidade * 1000) / 1000, preco: Math.round(lidos[n].preco * 100) / 100 })),
      }).catch(() => ({ erro: "A conexão caiu antes da resposta. Clique em Finalizar de novo: a venda não será duplicada." }));
      if ("erro" in r) { setErro(r.erro); return; }
      setFeita({ id: r.id, total, troco });
      limpar();
      campoBusca.current?.focus();
    });
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_22rem]">
      <div className="grid min-w-0 gap-3">
        {feita && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-900">
            <span><b>Venda nº {feita.id} gravada: {brl(feita.total)}.</b>{feita.troco > 0 && <span className="block text-lg font-bold">Troco: {brl(feita.troco)}</span>}</span>
            <Link href={`/vendas/${feita.id}`} className="flex min-h-11 items-center font-semibold underline">Ver comprovante</Link>
          </div>
        )}
        <div>
          <Campo rotulo="Produto (nome ou código)">
            <input ref={campoBusca} value={busca} autoComplete="off" enterKeyHint="search" placeholder="ex.: luva 3/4" className={cn(inputCls, "min-h-12")}
              onChange={(e) => digitar(e.target.value)}
              onKeyDown={async (e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                clearTimeout(espera.current);
                const termo = e.currentTarget.value;
                const r = await procurar(termo);
                // Leitor de código de barras digita o código e dá Enter.
                const exato = r.find((p) => p.codigo?.toUpperCase() === termo.trim().toUpperCase()) ?? (r.length === 1 ? r[0] : undefined);
                if (exato) adicionar(exato);
              }} />
          </Campo>
          {achados && (
            <ul className="mt-1 max-h-80 divide-y divide-stone-100 overflow-y-auto rounded-lg border border-stone-300 bg-white shadow">
              {achados.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => adicionar(p)} className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-stone-50 focus:bg-marca-50">
                    <span><span className="font-medium">{p.nome}</span>
                      <span className="block text-xs text-stone-600">{p.codigo && `${p.codigo} · `}{p.estoque === null ? "estoque sem contagem" : `estoque ${qtd(p.estoque)} ${p.unidade}`}</span></span>
                    <span className="shrink-0 font-semibold tabular-nums">{p.preco > 0 ? brl(p.preco) : "sem preço"}</span>
                  </button>
                </li>
              ))}
              <li>
                <button type="button" onClick={() => adicionar(null)} className="min-h-12 w-full px-3 text-left text-sm text-marca-800 hover:bg-stone-50">
                  {achados.length ? "Não é nenhum destes: " : "Nada encontrado: "}vender “{busca.trim()}” como item avulso
                </button>
              </li>
            </ul>
          )}
        </div>

        {itens.length === 0 ? <p className="rounded-lg border border-dashed border-stone-300 bg-white py-10 text-center text-sm text-stone-600">Busque um produto para começar a venda.</p> : (
          <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white" aria-label="Itens da venda">
            {itens.map((i, n) => (
              <li key={i.chave} className="grid gap-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  {i.produto_id === null
                    ? <input aria-label="Nome do item avulso" value={i.descricao} onChange={(e) => mudar(i.chave, { descricao: e.target.value })} className={inputCls} />
                    : <span className="font-medium">{i.descricao}</span>}
                  <button type="button" aria-label={`Tirar ${i.descricao}`} onClick={() => setItens((l) => l.filter((x) => x.chave !== i.chave))}
                    className="-mr-1 -mt-1 grid min-h-11 min-w-11 place-items-center rounded-lg text-lg text-red-700 hover:bg-red-50">×</button>
                </div>
                <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
                  <Campo rotulo={`Quantidade (${i.unidade})`}><input inputMode="decimal" value={i.quantidade} onChange={(e) => mudar(i.chave, { quantidade: e.target.value })} onFocus={(e) => e.target.select()} className={inputCls} /></Campo>
                  <Campo rotulo="Preço (R$)"><input inputMode="decimal" value={i.preco} placeholder="0,00" onChange={(e) => mudar(i.chave, { preco: e.target.value })} onFocus={(e) => e.target.select()} className={inputCls} /></Campo>
                  <span className="flex min-h-10 min-w-24 items-center justify-end font-semibold tabular-nums">{brl(totalItem(lidos[n]))}</span>
                </div>
                {i.estoque !== null && lidos[n].quantidade > i.estoque && (
                  <p className="text-xs text-amber-800">Só há {qtd(i.estoque)} {i.unidade} no estoque registrado. Dá para vender assim mesmo; depois confira a contagem.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="grid gap-3 rounded-lg border border-stone-200 border-t-4 border-t-marca-600 bg-white p-4 shadow-sm">
        <div className="flex items-baseline justify-between text-sm text-stone-600"><span>Subtotal</span><span className="tabular-nums">{brl(subtotal)}</span></div>
        <Campo rotulo="Desconto (R$)"><input inputMode="decimal" value={desconto} placeholder="0,00" onChange={(e) => setDesconto(e.target.value)} className={inputCls} /></Campo>
        <div className="flex items-baseline justify-between border-y border-stone-200 py-2"><span className="font-semibold">Total</span><span className="font-display text-4xl font-bold tabular-nums">{brl(Math.max(0, total))}</span></div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-semibold">Pagamento</legend>
          <div className="grid grid-cols-2 gap-2">
            {[...FORMAS, ["dividir", "Dividir em mais de uma"] as const].map(([f, rotulo]) => (
              <button key={f} type="button" aria-pressed={forma === f} onClick={() => { setForma(f); setErro(null); }}
                className={cn("min-h-11 rounded-lg border px-4 text-sm font-semibold", f === "dividir" && "col-span-2", forma === f ? "border-grafite-900 bg-grafite-900 text-white" : "border-stone-300 bg-white text-stone-800 hover:bg-stone-50")}>{rotulo}</button>
            ))}
          </div>
          {forma === "dividir" && (
            <div className="grid grid-cols-2 gap-2">
              {FORMAS.map(([f, rotulo]) => (
                <Campo key={f} rotulo={rotulo}><input inputMode="decimal" value={partes[f]} placeholder="0,00" onChange={(e) => setPartes({ ...partes, [f]: e.target.value })} className={inputCls} /></Campo>
              ))}
            </div>
          )}
          {pagos.dinheiro > 0 && (
            <Campo rotulo="Dinheiro recebido (para o troco, opcional)"><input inputMode="decimal" value={recebido} placeholder="0,00" onChange={(e) => setRecebido(e.target.value)} className={inputCls} /></Campo>
          )}
          {troco > 0 && <p className="flex justify-between text-lg font-bold"><span>Troco</span><span className="tabular-nums">{brl(troco)}</span></p>}
        </fieldset>

        <Campo rotulo={pagos.fiado > 0 ? "Cliente (obrigatório no fiado)" : "Cliente (opcional)"}>
          <input value={cliente} list="clientes-venda" autoComplete="off" className={inputCls}
            onChange={async (e) => { const t = e.target.value; setCliente(t); if (t.trim().length >= 2) setClientes(await buscarClientes(t).catch(() => [])); }} />
          <datalist id="clientes-venda">{clientes.map((c) => <option key={c.id} value={c.nome} />)}</datalist>
        </Campo>
        {pagos.fiado > 0 && podeLiberarLimite && (
          <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={liberar} onChange={(e) => setLiberar(e.target.checked)} className="size-5" /> Vender mesmo acima do limite de fiado</label>
        )}
        <Campo rotulo="Observação"><input value={observacao} maxLength={300} onChange={(e) => setObservacao(e.target.value)} className={inputCls} /></Campo>

        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        {!erro && problema && itens.length > 0 && <p className="text-sm text-stone-600">{problema}</p>}
        <button type="button" onClick={finalizar} disabled={gravando || !itens.length}
          className="min-h-12 rounded-lg bg-marca-700 px-4 font-semibold text-white hover:bg-marca-800 disabled:opacity-50">{gravando ? "Gravando…" : `Finalizar venda${total > 0 ? ` · ${brl(total)}` : ""}`}</button>
        {itens.length > 0 && <button type="button" disabled={gravando} onClick={() => { if (window.confirm("Limpar esta venda?")) limpar(); }} className="min-h-11 text-sm text-stone-600 hover:underline">Limpar venda</button>}
      </div>
    </div>
  );
}
