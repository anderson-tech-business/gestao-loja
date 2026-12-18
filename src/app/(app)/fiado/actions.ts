"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NADA_GRAVADO, erroBanco, falha, sucesso, validar, zData, zId, zTexto, zValor, type Estado } from "@/lib/acao";
import { distribuirPagamento, dividirQuitacao, quitacaoDoMes, totalDevido } from "@/lib/calculos";
import { normalizar } from "@/lib/normalizar";
import { exigirModulo } from "@/lib/permissoes";
import type { exigirUsuario } from "@/lib/supabase/server";
import { brl, hojeISO, lerTelefone, lerValor, plural } from "@/lib/formato";

type SB = Awaited<ReturnType<typeof exigirUsuario>>["sb"];
const mesRef = (data: string) => `${data.slice(0, 7)}-01`;
const atualizar = () => { revalidatePath("/fiado", "layout"); revalidatePath("/caixa", "layout"); revalidatePath("/"); };
const DE_VENDA = "Este fiado veio de uma venda. Para mudar ou excluir, cancele a venda em Vendas.";
/** Fiado criado pelo sistema de vendas só sai com o cancelamento da venda. */
async function veioDeVenda(sb: SB, id: number) {
  const { data } = await sb.from("fiados").select("venda_id").eq("id", id).maybeSingle();
  return data?.venda_id != null;
}

async function obterCliente(sb: SB, nome: string): Promise<number | string> {
  const buscar = () => sb.from("clientes").select("id").eq("nome_normalizado", normalizar(nome)).maybeSingle();
  const achado = await buscar();
  if (achado.data) return achado.data.id;
  const novo = await sb.from("clientes").insert({ nome: nome.trim().replace(/\s+/g, " ") }).select("id").single();
  if (novo.data) return novo.data.id;
  const deNovo = await buscar(); // criado em paralelo
  return deNovo.data?.id ?? erroBanco(novo.error);
}

const schemaFiado = z.object({
  cliente: zTexto("o cliente", 120),
  valor: zValor({ min: 0.01 }),
  produtos: z.string().trim().max(500).optional(),
  data: zData,
});

export async function lancarFiado(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schemaFiado, fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  const clienteId = await obterCliente(sb, v.dados.cliente);
  if (typeof clienteId === "string") return falha(clienteId);
  const { error } = await sb.from("fiados").insert({
    cliente_id: clienteId, valor: v.dados.valor, produtos: v.dados.produtos || null,
    data: v.dados.data, mes_referencia: mesRef(v.dados.data),
  });
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso(`Fiado de ${brl(v.dados.valor)} lançado para ${v.dados.cliente}.`);
}

export async function editarFiado(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schemaFiado.omit({ cliente: true }).extend({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  if (await veioDeVenda(sb, v.dados.id)) return falha(DE_VENDA);
  const { data, error } = await sb.from("fiados").update({
    valor: v.dados.valor, produtos: v.dados.produtos || null, data: v.dados.data, mes_referencia: mesRef(v.dados.data),
  }).eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso("Lançamento atualizado.");
}

export async function excluirFiado(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  if (await veioDeVenda(sb, v.dados.id)) return falha(DE_VENDA);
  const { data, error } = await sb.from("fiados").delete().eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso("Lançamento excluído.");
}

const schemaPagamento = z.object({
  cliente_id: zId,
  mes: z.string().regex(/^\d{4}-\d{2}$/, "Escolha o mês"),
  valor: zValor({ min: 0.01 }),
  data: zData,
  observacao: z.string().trim().max(300).optional(),
});

export async function registrarPagamento(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schemaPagamento, fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  const { error } = await sb.from("fiado_pagamentos").insert({
    cliente_id: v.dados.cliente_id, mes_referencia: `${v.dados.mes}-01`, valor: v.dados.valor,
    data: v.dados.data, observacao: v.dados.observacao || null,
  });
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso(`Pagamento de ${brl(v.dados.valor)} registrado.`);
}

export async function quitarMes(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ cliente_id: zId, mes: z.string().regex(/^\d{4}-\d{2}-01$/), data: zData }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  const { data: meses, error: erroLeitura } = await sb.from("v_fiado_cliente_mes").select("mes_referencia, saldo").eq("cliente_id", v.dados.cliente_id);
  if (erroLeitura) return falha(erroBanco(erroLeitura));
  const saldo = quitacaoDoMes(meses ?? [], v.dados.mes); // crédito de outro mês já descontado
  if (saldo <= 0) return falha("Não há saldo a quitar neste mês.");
  const { error } = await sb.from("fiado_pagamentos").insert({
    cliente_id: v.dados.cliente_id, mes_referencia: v.dados.mes, valor: saldo, data: v.dados.data, observacao: "Quitação do mês",
  });
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso(`Mês quitado (${brl(saldo)}).`);
}

/** Quita o total devido (um pagamento por mês, para manter o histórico); crédito de um mês abate os outros. */
export async function quitarTudo(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ cliente_id: zId, data: zData }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  const { data: meses, error: erroLeitura } = await sb.from("v_fiado_cliente_mes").select("mes_referencia, saldo")
    .eq("cliente_id", v.dados.cliente_id);
  if (erroLeitura) return falha(erroBanco(erroLeitura));
  const linhas = dividirQuitacao(meses ?? []).map((m) => ({
    cliente_id: v.dados.cliente_id, mes_referencia: m.mes_referencia, valor: m.valor,
    data: v.dados.data, observacao: "Quitação total",
  }));
  if (linhas.length === 0) return falha("Não há saldo a quitar.");
  const { error } = await sb.from("fiado_pagamentos").insert(linhas);
  if (error) return falha(erroBanco(error));
  atualizar();
  const total = linhas.reduce((a, l) => a + l.valor, 0);
  return sucesso(`Tudo quitado (${brl(total)} em ${linhas.length} ${linhas.length === 1 ? "mês" : "meses"}).`);
}

export async function excluirPagamento(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  const { data, error } = await sb.from("fiado_pagamentos").delete().eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso("Pagamento excluído.");
}

/** Recebe qualquer valor e abate dos meses em aberto, do mais antigo ao mais novo. */
export async function receberFiado(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({
    cliente_id: z.coerce.number({ error: "Escolha o cliente" }).int().positive("Escolha o cliente"), valor: zValor({ min: 0.01 }), data: zData,
    forma: z.enum(["dinheiro", "pix", "cartao"], { error: "Escolha a forma" }),
  }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  const { data: meses, error: erroLeitura } = await sb.from("v_fiado_cliente_mes").select("mes_referencia, saldo").eq("cliente_id", v.dados.cliente_id);
  if (erroLeitura) return falha(erroBanco(erroLeitura));
  const { partes, sobra } = distribuirPagamento(meses ?? [], v.dados.valor);
  const deve = totalDevido(meses ?? []);
  if (sobra > 0) return falha(deve > 0 ? `Este cliente deve ${brl(deve)}. O valor recebido não pode ser maior que a dívida.` : "Este cliente não está devendo.");
  const { error } = await sb.from("fiado_pagamentos").insert(partes.map((p) => ({
    cliente_id: v.dados.cliente_id, mes_referencia: p.mes_referencia, valor: p.valor, data: v.dados.data, forma: v.dados.forma,
  })));
  if (error) return falha(erroBanco(error));
  atualizar();
  const resta = Math.round((deve - v.dados.valor) * 100) / 100;
  return sucesso(`Recebido ${brl(v.dados.valor)}${partes.length > 1 ? `, dividido em ${plural(partes.length, "mês", "meses")}` : ""}. ${resta > 0 ? `Ainda deve ${brl(resta)}.` : "Dívida quitada."}`);
}

// ---------------------------------------------------------------- cadastro e cobrança
export async function salvarContato(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId, nome: zTexto("o nome", 120).optional(), telefone: z.string().max(30), limite: z.string().max(20).optional() }), fd);
  if ("erro" in v) return falha(v.erro);
  const telefone = lerTelefone(v.dados.telefone);
  if (v.dados.telefone.trim() && !telefone) return falha("Telefone inválido. Escreva com o DDD, ex.: (84) 99999-0000.");
  const limiteTexto = v.dados.limite?.trim();
  const limite = limiteTexto ? lerValor(limiteTexto) : null;
  if (limiteTexto && (limite === null || limite < 0)) return falha("Limite de fiado inválido.");
  const { sb } = await exigirModulo("fiado", "editar");
  const { data, error } = await sb.from("clientes").update({
    telefone, ...(v.dados.limite !== undefined && { limite_fiado: limite }), ...(v.dados.nome && { nome: v.dados.nome.replace(/\s+/g, " ") }),
  }).eq("id", v.dados.id).select("id");
  if (error?.code === "23505") return falha("Já existe outro cliente com esse nome. Se for a mesma pessoa, junte os cadastros.");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso("Cadastro salvo.");
}

export async function marcarCobrado(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  const { data, error } = await sb.from("clientes").update({ ultima_cobranca: hojeISO() }).eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso("Cobrança de hoje anotada.");
}

/** Passa tudo de `origem` (id ou nome) para `destino` e apaga o cadastro de origem. */
export async function juntarClientes(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ destino: zId, origem: zId.optional(), origem_nome: z.string().trim().max(120).optional() }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("fiado", "editar");
  let origem = v.dados.origem;
  if (!origem) {
    const { data } = await sb.from("clientes").select("id").eq("nome_normalizado", normalizar(v.dados.origem_nome ?? "")).maybeSingle();
    if (!data) return falha("Não achei esse cliente. Escolha um nome da lista.");
    origem = Number(data.id);
  }
  const { error } = await sb.rpc("juntar_clientes", { p_origem: origem, p_destino: v.dados.destino });
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso("Cadastros juntados.");
}
