"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirModulo, meuPerfil, pode } from "@/lib/permissoes";
import { hojeISO } from "@/lib/formato";
import type { DadosNota } from "@/lib/nota";

const TIPOS = ["image/jpeg", "image/png", "image/webp", "application/pdf", "text/xml", "application/xml"];
const MAX = 4 * 1024 * 1024;

const schemaIa = z.object({
  fornecedor: z.string().nullable(),
  cnpj: z.string().nullable(),
  numero_nota: z.string().nullable(),
  data_emissao: z.string().nullable().describe("AAAA-MM-DD"),
  itens: z.array(z.object({
    descricao: z.string(),
    quantidade: z.number(),
    unidade: z.string().nullable(),
    valor_unitario: z.number(),
    valor_total: z.number(),
  })),
  valor_total_nota: z.number().nullable(),
});

export type LeituraNotaIa = { ok: true; dados: DadosNota; fonte: string } | { ok: false; erro: string };

/** Lê a foto da nota com IA (só quando não há XML). A chave lida do QR Code, se houver, vem junto. */
export async function lerNotaComIa(fd: FormData): Promise<LeituraNotaIa> {
  await exigirModulo("produtos", "editar");
  const arquivo = fd.get("arquivo");
  if (!(arquivo instanceof File) || !arquivo.type.startsWith("image/")) return { ok: false, erro: "Envie uma foto da nota." };
  if (arquivo.size > MAX) return { ok: false, erro: "Foto grande demais." };
  const { lerDocumento, IaIndisponivel } = await import("@/lib/ia");
  try {
    const r = await lerDocumento({ base64: Buffer.from(await arquivo.arrayBuffer()).toString("base64"), mime: arquivo.type }, schemaIa,
      "Esta imagem é uma nota fiscal de COMPRA de uma loja de material de construção (NF-e/DANFE, NFC-e ou cupom). " +
      "Extraia o fornecedor (emitente), CNPJ do emitente, número da nota, data de emissão, todos os itens e o valor total da nota. " +
      "Valores em reais como número com ponto decimal. Não invente: use null no que não conseguir ler e não inclua itens ilegíveis.");
    const d = r.dados;
    const data = d.data_emissao && /^\d{4}-\d{2}-\d{2}$/.test(d.data_emissao) && !Number.isNaN(Date.parse(d.data_emissao)) ? d.data_emissao : null;
    return {
      ok: true, fonte: `IA (${r.provedor})`,
      dados: {
        fornecedor: (d.fornecedor ?? "").trim().slice(0, 120),
        cnpj: (d.cnpj ?? "").replace(/\D/g, "").slice(0, 14),
        numero: (d.numero_nota ?? "").replace(/\D/g, "").slice(0, 12),
        data_emissao: data,
        itens: d.itens.filter((i) => i.descricao.trim()).slice(0, 200).map((i) => ({
          descricao: i.descricao.trim().slice(0, 200), quantidade: Math.max(0, i.quantidade), unidade: (i.unidade ?? "UN").toUpperCase().slice(0, 10),
          valor_unitario: Math.max(0, i.valor_unitario), valor_total: Math.max(0, i.valor_total),
        })),
        valor_total_nota: d.valor_total_nota,
        chave_acesso: null,
      },
    };
  } catch (e) {
    if (e instanceof IaIndisponivel) return { ok: false, erro: "Não consegui ler a nota automaticamente agora. Preencha os itens à mão." };
    return { ok: false, erro: "Não consegui ler esta foto. Preencha à mão." };
  }
}

export type Sugestao = { descricao: string; produto_id: number; nome: string; categoria_id: number; preco_venda: number | null; fonte: string };

/** Para cada descrição da nota, o produto já cadastrado mais provável (apelido ou nome parecido). */
export async function sugerirProdutos(cnpj: string, descricoes: string[]): Promise<Sugestao[]> {
  const { sb } = await exigirModulo("produtos", "editar");
  const { data } = await sb.rpc("sugerir_produtos", { cnpj_nota: cnpj.replace(/\D/g, ""), descricoes: descricoes.slice(0, 200).map((d) => d.slice(0, 200)) });
  return ((data ?? []) as Sugestao[]).map((s) => ({ ...s, preco_venda: s.preco_venda === null ? null : Number(s.preco_venda) }));
}

export type ProdutoBusca = { id: number; nome: string; categoria_id: number; preco_venda: number | null };

/** Busca de produto para associar a um item da nota. */
export async function buscarProdutos(termo: string): Promise<ProdutoBusca[]> {
  const { sb } = await exigirModulo("produtos", "editar");
  const t = termo.trim().slice(0, 60);
  if (t.length < 2) return [];
  const { data } = await sb.from("v_produto_ultima_compra").select("produto_id, nome, categoria_id, preco_venda")
    .ilike("nome", `%${t.replace(/[%_]/g, "")}%`).order("nome").limit(15);
  return (data ?? []).map((p) => ({ id: p.produto_id, nome: p.nome, categoria_id: p.categoria_id, preco_venda: p.preco_venda === null ? null : Number(p.preco_venda) }));
}

export async function notaJaLancada(chave: string | null, cnpj: string, numero: string): Promise<string | null> {
  const { sb } = await exigirModulo("produtos", "editar");
  let q = sb.from("notas_compra").select("fornecedor, numero, data_emissao").limit(1);
  if (chave) q = q.eq("chave_acesso", chave);
  else if (cnpj.length === 14 && numero) q = q.eq("cnpj", cnpj).eq("numero", numero);
  else return null;
  const { data } = await q.maybeSingle();
  return data ? `Esta nota já foi lançada (${data.fornecedor ?? "fornecedor"} · NF ${data.numero ?? "?"}).` : null;
}

const zNum = z.number().finite();
const schemaSalvar = z.object({
  nota: z.object({
    fornecedor: z.string().trim().max(120),
    cnpj: z.string().regex(/^(\d{14})?$/, "CNPJ deve ter 14 números"),
    numero: z.string().trim().max(20),
    data_emissao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data de emissão"),
    valor_total: zNum.min(0).nullable(),
    chave_acesso: z.string().regex(/^(\d{44})?$/).nullable(),
    leitura: z.string().max(40),
  }),
  itens: z.array(z.object({
    descricao: z.string().max(200),
    produto_id: z.number().int().positive().nullable(),
    novo_nome: z.string().trim().max(200).nullable(),
    categoria_id: z.number().int().positive().nullable(),
    unidade: z.string().max(10),
    quantidade: zNum.positive("Quantidade deve ser maior que zero"),
    valor_unitario: zNum.min(0),
    preco_venda: zNum.min(0),
  }).refine((i) => i.produto_id || (i.novo_nome && i.categoria_id), "Cada item precisa de um produto ou de nome e categoria para criar")).min(1, "A nota precisa de pelo menos um item").max(200),
  boleto: z.object({ vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), valor: zNum.positive() }).nullable(),
});

export type ResultadoNota = { ok: true; msg: string } | { ok: false; erro: string };

/** "Confirmar e salvar": guarda o arquivo e grava tudo numa transação (função importar_nota). */
export async function salvarNota(fd: FormData): Promise<ResultadoNota> {
  const { sb } = await exigirModulo("produtos", "editar");
  let bruto: unknown;
  try { bruto = JSON.parse(String(fd.get("dados") ?? "")); } catch { return { ok: false, erro: "Dados inválidos." }; }
  const v = schemaSalvar.safeParse(bruto);
  if (!v.success) return { ok: false, erro: v.error.issues[0]?.message ?? "Confira os dados." };
  const dados = v.data;
  if (dados.boleto && !pode(await meuPerfil(), "saidas", "editar")) return { ok: false, erro: "Você não pode lançar boletos; desmarque essa opção." };

  // Arquivo da nota (opcional) no Storage privado.
  let caminho: string | null = null;
  const arquivo = fd.get("arquivo");
  if (arquivo instanceof File && arquivo.size > 0) {
    if (!TIPOS.includes(arquivo.type) || arquivo.size > MAX) return { ok: false, erro: "Arquivo da nota inválido ou grande demais." };
    const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" }[arquivo.type] ?? "xml";
    caminho = `${hojeISO().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
    const up = await sb.storage.from("notas").upload(caminho, arquivo, { contentType: arquivo.type });
    if (up.error) return { ok: false, erro: "Não foi possível guardar o arquivo da nota." };
  }

  const { error } = await sb.rpc("importar_nota", { dados: { ...dados, nota: { ...dados.nota, arquivo_path: caminho } } });
  if (error) {
    if (caminho) await sb.storage.from("notas").remove([caminho]);
    if (error.code === "23505") return { ok: false, erro: "Esta nota já foi lançada." };
    if (error.code === "42501") return { ok: false, erro: "Sem permissão para lançar notas." };
    return { ok: false, erro: "Não foi possível salvar a nota. Confira os dados e tente de novo." };
  }
  revalidatePath("/produtos", "layout");
  revalidatePath("/saidas");
  revalidatePath("/");
  const n = dados.itens.length;
  return { ok: true, msg: `Nota salva: ${n} ${n === 1 ? "item" : "itens"} no estoque${dados.boleto ? " e boleto lançado" : ""}.` };
}
