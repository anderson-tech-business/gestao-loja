"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { brl, custo, lerValor, num } from "@/lib/formato";
import { acharChave, diferencaTotal, infoDaChave, lerXmlNota, type DadosNota } from "@/lib/nota";
import { arquivoParaCanvas, comprimirImagem, lerCodigos, pdfParaCanvas, textoDoPdf } from "@/lib/leitura/navegador";
import { Campo, cn, inputCls } from "@/components/ui";
import { buscarProdutos, lerNotaComIa, notaJaLancada, salvarNota, sugerirProdutos, type ProdutoBusca } from "./nota-actions";

type Categoria = { id: number; nome: string };

/** Linha editável da conferência (números como texto, no formato brasileiro). */
type Linha = {
  chave: number;
  descricao: string; quantidade: string; unidade: string; valor_unitario: string; valor_total: string;
  produto: { id: number; nome: string } | null; fonteSugestao: string | null;
  novo: boolean; novo_nome: string; categoria_id: string; preco_venda: string;
};

const qtdTxt = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
const valorDe = (s: string) => lerValor(s) ?? 0;
let seq = 0;

function linhaDe(i: DadosNota["itens"][number]): Linha {
  return {
    chave: ++seq, descricao: i.descricao, quantidade: qtdTxt(i.quantidade), unidade: i.unidade || "UN",
    valor_unitario: custo(i.valor_unitario), valor_total: num(i.valor_total),
    produto: null, fonteSugestao: null, novo: false, novo_nome: i.descricao, categoria_id: "", preco_venda: "",
  };
}

const vazia = (): DadosNota => ({ fornecedor: "", cnpj: "", numero: "", data_emissao: null, itens: [], valor_total_nota: null, chave_acesso: null });

/** Importar nota de compra: XML/QR Code/chave sem IA; foto pela IA; sempre com conferência. */
export function ImportarNota({ categorias, podeBoleto, hoje }: { categorias: Categoria[]; podeBoleto: boolean; hoje: string }) {
  const [estado, setEstado] = useState<"escolher" | "lendo" | "conferir">("escolher");
  const [passo, setPasso] = useState("");
  const [erro, setErro] = useState("");
  const [salvo, setSalvo] = useState("");
  const [fonte, setFonte] = useState("");
  const [previa, setPrevia] = useState<{ url: string; tipo: "img" | "pdf" | "xml" } | null>(null);
  const [envio, setEnvio] = useState<File | null>(null);
  const [cab, setCab] = useState({ fornecedor: "", cnpj: "", numero: "", data_emissao: hoje, valor_total: "", chave_acesso: "" });
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [boleto, setBoleto] = useState({ lancar: false, vencimento: hoje, valor: "" });
  const [duplicada, setDuplicada] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const fotoRef = useRef<HTMLInputElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa.url); }, [previa]);

  const chaveDup = `${cab.chave_acesso}|${cab.cnpj}|${cab.numero}`;
  useEffect(() => {
    if (estado !== "conferir") return;
    let ativo = true;
    const t = setTimeout(() => {
      notaJaLancada(cab.chave_acesso || null, cab.cnpj.replace(/\D/g, ""), cab.numero.trim()).then((m) => { if (ativo) setDuplicada(m); });
    }, 400);
    return () => { ativo = false; clearTimeout(t); };
  }, [estado, chaveDup]); // eslint-disable-line react-hooks/exhaustive-deps

  async function conferir(d: DadosNota, comoLeu: string) {
    setFonte(comoLeu);
    setCab({
      fornecedor: d.fornecedor, cnpj: d.cnpj, numero: d.numero, data_emissao: d.data_emissao ?? hoje,
      valor_total: d.valor_total_nota !== null ? num(d.valor_total_nota) : "", chave_acesso: d.chave_acesso ?? "",
    });
    let novas = d.itens.map(linhaDe);
    if (novas.length) {
      setPasso("Procurando os produtos já cadastrados…");
      const sug = await sugerirProdutos(d.cnpj, novas.map((l) => l.descricao)).catch(() => []);
      const porDesc = new Map(sug.map((s) => [s.descricao, s]));
      novas = novas.map((l) => {
        const s = porDesc.get(l.descricao);
        return s ? { ...l, produto: { id: s.produto_id, nome: s.nome }, fonteSugestao: s.fonte, preco_venda: s.preco_venda !== null ? num(s.preco_venda) : "" } : l;
      });
    }
    setLinhas(novas.length ? novas : [linhaDe({ descricao: "", quantidade: 1, unidade: "UN", valor_unitario: 0, valor_total: 0 })]);
    setBoleto({ lancar: false, vencimento: hoje, valor: d.valor_total_nota !== null ? num(d.valor_total_nota) : "" });
    setEstado("conferir");
  }

  function recomecar() {
    setEstado("escolher"); setErro(""); setPrevia(null); setEnvio(null); setLinhas([]); setDuplicada(null);
    if (fotoRef.current) fotoRef.current.value = "";
    if (arquivoRef.current) arquivoRef.current.value = "";
  }

  /** Junta o que a chave de acesso informa (CNPJ, número) ao que foi lido. */
  const comChave = (d: DadosNota, chave: string | null): DadosNota => {
    if (!chave) return d;
    const info = infoDaChave(chave);
    return { ...d, chave_acesso: chave, cnpj: info.cnpj, numero: info.numero };
  };

  async function ler(arquivo: File) {
    setErro(""); setSalvo("");
    const xml = arquivo.type.includes("xml") || /\.xml$/i.test(arquivo.name);
    const pdf = arquivo.type === "application/pdf";
    if (!xml && !pdf && !arquivo.type.startsWith("image/")) { setErro("Use foto, PDF ou o XML da nota."); return; }
    setPrevia({ url: URL.createObjectURL(arquivo), tipo: xml ? "xml" : pdf ? "pdf" : "img" });
    setEstado("lendo");
    try {
      if (xml) {
        setPasso("Lendo o XML da nota…");
        const d = lerXmlNota(await arquivo.text());
        if (!d) { setErro("Este XML não é de uma NF-e/NFC-e."); setEstado("escolher"); return; }
        setEnvio(arquivo);
        return conferir(d, "XML da nota (sem IA)");
      }
      let chave: string | null = null;
      let canvas: HTMLCanvasElement;
      if (pdf) {
        setPasso("Procurando a chave de acesso no PDF…");
        chave = acharChave(await textoDoPdf(arquivo).catch(() => ""));
        canvas = await pdfParaCanvas(arquivo);
      } else {
        canvas = await arquivoParaCanvas(arquivo);
      }
      if (!chave) {
        setPasso("Procurando QR Code ou código de barras da chave…");
        const codigo = await lerCodigos(canvas, ["QR_CODE", "CODE_128"]);
        chave = codigo ? acharChave(codigo) : null;
      }
      setPasso("Lendo os itens com IA (pode levar alguns segundos)…");
      const foto = await comprimirImagem(canvas, 1600);
      setEnvio(pdf && arquivo.size <= 4 * 1024 * 1024 ? arquivo : foto);
      const corpo = new FormData();
      corpo.set("arquivo", foto);
      const r = await lerNotaComIa(corpo);
      if (!r.ok) {
        setErro(r.erro);
        return conferir(comChave(vazia(), chave), chave ? "chave de acesso (itens à mão)" : "preenchimento manual");
      }
      return conferir(comChave(r.dados, chave), chave ? `chave de acesso + ${r.fonte}` : r.fonte);
    } catch {
      setErro("Não consegui ler este arquivo. Preencha à mão.");
      return conferir(vazia(), "preenchimento manual");
    }
  }

  const mudar = (chave: number, campos: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.chave === chave ? { ...l, ...campos } : l)));
  const somaItens = useMemo(() => linhas.reduce((a, l) => a + valorDe(l.valor_total), 0), [linhas]);
  const totalNota = cab.valor_total.trim() ? valorDe(cab.valor_total) : null;
  const diferenca = diferencaTotal(linhas.map((l) => ({ valor_total: valorDe(l.valor_total) })), totalNota);

  async function confirmar() {
    setErro("");
    const itens = linhas.filter((l) => l.descricao.trim() || l.produto || l.novo_nome.trim());
    for (const [i, l] of itens.entries()) {
      if (!l.produto && !l.novo) return setErro(`Item ${i + 1}: escolha um produto cadastrado ou marque "criar novo".`);
      if (l.novo && (!l.novo_nome.trim() || !l.categoria_id)) return setErro(`Item ${i + 1}: informe nome e categoria do produto novo.`);
      if (!(valorDe(l.quantidade) > 0)) return setErro(`Item ${i + 1}: quantidade inválida.`);
      if (!l.preco_venda.trim()) return setErro(`Item ${i + 1}: informe o preço de venda.`);
    }
    const dados = {
      nota: {
        fornecedor: cab.fornecedor, cnpj: cab.cnpj.replace(/\D/g, ""), numero: cab.numero.trim(), data_emissao: cab.data_emissao,
        valor_total: totalNota, chave_acesso: cab.chave_acesso || null, leitura: fonte.slice(0, 40),
      },
      itens: itens.map((l) => ({
        descricao: l.descricao.trim(), produto_id: l.novo ? null : (l.produto?.id ?? null),
        novo_nome: l.novo ? l.novo_nome.trim() : null, categoria_id: l.novo ? Number(l.categoria_id) : null,
        unidade: l.unidade.trim().toUpperCase() || "UN", quantidade: valorDe(l.quantidade), valor_unitario: valorDe(l.valor_unitario), preco_venda: valorDe(l.preco_venda),
      })),
      boleto: boleto.lancar ? { vencimento: boleto.vencimento, valor: valorDe(boleto.valor) } : null,
    };
    const fd = new FormData();
    fd.set("dados", JSON.stringify(dados));
    if (envio) fd.set("arquivo", envio);
    setSalvando(true);
    const r = await salvarNota(fd).catch(() => ({ ok: false as const, erro: "Falha de conexão. Tente de novo." }));
    setSalvando(false);
    if (!r.ok) return setErro(r.erro);
    recomecar();
    setSalvo(r.msg);
  }

  const escolha = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) void ler(f); };

  if (estado !== "conferir") {
    return (
      <div className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={estado === "lendo"} onClick={() => fotoRef.current?.click()}
            className="min-h-12 rounded-lg bg-marca-700 px-5 font-semibold text-white hover:bg-marca-800 disabled:opacity-50">📷 Tirar foto da nota</button>
          <button type="button" disabled={estado === "lendo"} onClick={() => arquivoRef.current?.click()}
            className="min-h-12 rounded-lg border border-stone-300 bg-white px-5 font-semibold hover:bg-stone-50 disabled:opacity-50">Escolher foto, PDF ou XML</button>
          <button type="button" disabled={estado === "lendo"} onClick={() => conferir(vazia(), "preenchimento manual")}
            className="min-h-12 rounded-lg border border-stone-300 bg-white px-5 font-semibold hover:bg-stone-50 disabled:opacity-50">Digitar a nota à mão</button>
          <input ref={fotoRef} type="file" accept="image/*" capture="environment" hidden onChange={escolha} />
          <input ref={arquivoRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.xml,text/xml,application/xml" hidden onChange={escolha} />
        </div>
        <p className="text-sm text-stone-600">Dica: o XML da nota (o fornecedor costuma mandar por e-mail) é lido na hora, sem erro e sem IA.</p>
        {estado === "lendo" && <p role="status" className="rounded-lg bg-stone-100 px-3 py-2 text-sm">{passo}</p>}
        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        {salvo && <p role="status" className="rounded-lg bg-marca-50 px-3 py-2 text-sm text-emerald-700">{salvo}</p>}
      </div>
    );
  }

  return (
    <div className={cn("grid gap-4", previa && previa.tipo !== "xml" && "2xl:grid-cols-[minmax(0,2fr)_minmax(0,5fr)]")}>
      {previa && previa.tipo !== "xml" && (
        <div className="2xl:sticky 2xl:top-4 2xl:self-start">
          {previa.tipo === "pdf"
            ? <iframe src={previa.url} title="Nota importada" className="h-[40rem] w-full rounded-lg border border-stone-200" />
            // eslint-disable-next-line @next/next/no-img-element -- prévia local do arquivo escolhido
            : <img src={previa.url} alt="Nota importada" className="max-h-[40rem] w-full rounded-lg border border-stone-200 object-contain" />}
        </div>
      )}
      <div className="grid content-start gap-4">
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
          <p className="font-semibold">Confira antes de salvar</p>
          <p>Lido por: {fonte}. Nada foi gravado ainda. Compare cada item com a nota.</p>
        </div>
        {duplicada && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{duplicada}</p>}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Campo rotulo="Fornecedor" className="xl:col-span-2"><input value={cab.fornecedor} onChange={(e) => setCab({ ...cab, fornecedor: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="CNPJ"><input value={cab.cnpj} onChange={(e) => setCab({ ...cab, cnpj: e.target.value })} inputMode="numeric" className={inputCls} /></Campo>
          <Campo rotulo="Número da nota"><input value={cab.numero} onChange={(e) => setCab({ ...cab, numero: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="Data de emissão"><input type="date" value={cab.data_emissao} onChange={(e) => setCab({ ...cab, data_emissao: e.target.value })} className={inputCls} /></Campo>
          <Campo rotulo="Valor total da nota (R$)"><input value={cab.valor_total} onChange={(e) => setCab({ ...cab, valor_total: e.target.value })} inputMode="decimal" className={inputCls} /></Campo>
          {cab.chave_acesso && <p className="self-end break-all text-xs text-stone-600 sm:col-span-2 xl:col-span-4">Chave de acesso: {cab.chave_acesso.match(/.{1,4}/g)?.join(" ")}</p>}
        </div>

        <div className="grid gap-3">
          {linhas.map((l, i) => (
            <ItemConferencia key={l.chave} n={i + 1} linha={l} categorias={categorias} mudar={(c) => mudar(l.chave, c)}
              remover={linhas.length > 1 ? () => setLinhas((ls) => ls.filter((x) => x.chave !== l.chave)) : undefined} />
          ))}
          <button type="button" onClick={() => setLinhas((ls) => [...ls, linhaDe({ descricao: "", quantidade: 1, unidade: "UN", valor_unitario: 0, valor_total: 0 })])}
            className="justify-self-start rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-stone-50">+ Adicionar item</button>
        </div>

        <p className={cn("rounded-lg px-3 py-2 text-sm", Math.abs(diferenca) >= 0.05 ? "bg-red-50 font-semibold text-red-700" : "bg-stone-100")}>
          Soma dos itens: {brl(somaItens)}{totalNota !== null && <> · Total da nota: {brl(totalNota)}</>}
          {Math.abs(diferenca) >= 0.05 && <> · Diferença de {brl(Math.abs(diferenca))}: confira se falta item ou se há frete, desconto ou imposto na nota.</>}
        </p>

        {podeBoleto && (
          <div className="grid gap-3 rounded-lg border border-stone-200 p-3 sm:grid-cols-[auto_1fr_1fr] sm:items-end">
            <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={boleto.lancar} onChange={(e) => setBoleto({ ...boleto, lancar: e.target.checked })} className="size-5" />
              Lançar também um boleto a pagar
            </label>
            {boleto.lancar && <>
              <Campo rotulo="Vencimento"><input type="date" value={boleto.vencimento} onChange={(e) => setBoleto({ ...boleto, vencimento: e.target.value })} className={inputCls} /></Campo>
              <Campo rotulo="Valor (R$)"><input value={boleto.valor} onChange={(e) => setBoleto({ ...boleto, valor: e.target.value })} inputMode="decimal" className={inputCls} /></Campo>
            </>}
          </div>
        )}

        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={salvando} onClick={confirmar}
            className="min-h-12 rounded-lg bg-marca-700 px-6 font-semibold text-white hover:bg-marca-800 disabled:opacity-50">{salvando ? "Salvando…" : "Confirmar e salvar"}</button>
          <button type="button" onClick={recomecar} className="min-h-12 rounded-lg border border-stone-300 bg-white px-5 hover:bg-stone-50">Cancelar</button>
        </div>
      </div>
    </div>
  );
}

/** Um item da nota: dados como vieram + a qual produto do cadastro ele corresponde. */
function ItemConferencia({ n, linha: l, categorias, mudar, remover }: {
  n: number; linha: Linha; categorias: Categoria[]; mudar: (c: Partial<Linha>) => void; remover?: () => void;
}) {
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<ProdutoBusca[]>([]);
  const [trocando, setTrocando] = useState(!l.produto);

  useEffect(() => {
    if (!trocando || busca.trim().length < 2) return;
    let ativo = true;
    const t = setTimeout(() => buscarProdutos(busca).then((r) => { if (ativo) setResultados(r); }), 300);
    return () => { ativo = false; clearTimeout(t); };
  }, [busca, trocando]);

  const recalcular = (q: string, u: string) => num(Math.round(valorDe(q) * valorDe(u) * 100) / 100);

  return (
    <div className="grid gap-3 rounded-lg border border-stone-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-semibold text-stone-700">Item {n}</span>
        {remover && <button type="button" onClick={remover} className="text-sm text-red-700 underline">Remover item</button>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[3fr_1fr_1fr_1fr_1fr]">
        <Campo rotulo="Descrição na nota"><input value={l.descricao} onChange={(e) => mudar({ descricao: e.target.value })} className={inputCls} /></Campo>
        <Campo rotulo="Quantidade"><input value={l.quantidade} inputMode="decimal" onChange={(e) => mudar({ quantidade: e.target.value, valor_total: recalcular(e.target.value, l.valor_unitario) })} className={inputCls} /></Campo>
        <Campo rotulo="Unidade"><input value={l.unidade} onChange={(e) => mudar({ unidade: e.target.value })} className={inputCls} /></Campo>
        <Campo rotulo="Valor unitário"><input value={l.valor_unitario} inputMode="decimal" onChange={(e) => mudar({ valor_unitario: e.target.value, valor_total: recalcular(l.quantidade, e.target.value) })} className={inputCls} /></Campo>
        <Campo rotulo="Total do item"><input value={l.valor_total} inputMode="decimal" onChange={(e) => mudar({ valor_total: e.target.value })} className={inputCls} /></Campo>
      </div>

      <div className="grid gap-2 border-t border-stone-100 pt-3 lg:grid-cols-[3fr_1fr]">
        <div className="grid gap-2">
          {l.produto && !trocando && !l.novo ? (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <span>Produto: <strong>{l.produto.nome}</strong></span>
              {l.fonteSugestao && <span className="rounded bg-stone-100 px-2 py-0.5 text-xs text-stone-600">{l.fonteSugestao === "apelido" ? "já usado antes" : "sugestão: nome parecido"}</span>}
              <button type="button" onClick={() => setTrocando(true)} className="text-marca-800 underline">trocar</button>
            </p>
          ) : (
            <div className="grid gap-2">
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="radio" checked={!l.novo} onChange={() => mudar({ novo: false })} className="size-4" /> Produto já cadastrado</label>
                <label className="flex items-center gap-2"><input type="radio" checked={l.novo} onChange={() => mudar({ novo: true, produto: null })} className="size-4" /> Criar produto novo</label>
              </div>
              {l.novo ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Campo rotulo="Nome do produto novo"><input value={l.novo_nome} onChange={(e) => mudar({ novo_nome: e.target.value })} className={inputCls} /></Campo>
                  <Campo rotulo="Categoria">
                    <select value={l.categoria_id} onChange={(e) => mudar({ categoria_id: e.target.value })} className={inputCls}>
                      <option value="">Escolha…</option>
                      {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                  </Campo>
                </div>
              ) : (
                <div className="relative">
                  <Campo rotulo="Buscar produto cadastrado">
                    <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="digite parte do nome" className={inputCls} />
                  </Campo>
                  {busca.trim().length >= 2 && resultados.length > 0 && (
                    <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-stone-200 bg-white shadow-lg">
                      {resultados.map((p) => (
                        <li key={p.id}>
                          <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-stone-100"
                            onClick={() => { mudar({ produto: { id: p.id, nome: p.nome }, fonteSugestao: null, novo: false, preco_venda: l.preco_venda || (p.preco_venda !== null ? num(p.preco_venda) : "") }); setTrocando(false); setBusca(""); setResultados([]); }}>
                            {p.nome}{p.preco_venda !== null && <span className="text-stone-500"> · venda {brl(p.preco_venda)}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        <Campo rotulo="Preço de venda (R$)"><input value={l.preco_venda} inputMode="decimal" onChange={(e) => mudar({ preco_venda: e.target.value })} className={inputCls} /></Campo>
      </div>
    </div>
  );
}
