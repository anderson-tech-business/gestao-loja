"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NADA_GRAVADO, erroBanco, falha, sucesso, validar, zData, zId, zTexto, zValor, type Estado } from "@/lib/acao";
import { dividirQuitacao } from "@/lib/calculos";
import { normalizar } from "@/lib/normalizar";
import { exigirModulo } from "@/lib/permissoes";
import type { exigirUsuario } from "@/lib/supabase/server";
import { brl } from "@/lib/formato";

type SB = Awaited<ReturnType<typeof exigirUsuario>>["sb"];
const mesRef = (data: string) => `${data.slice(0, 7)}-01`;
const atualizar = () => { revalidatePath("/fiado", "layout"); revalidatePath("/"); };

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
  const { data: linha } = await sb.from("v_fiado_cliente_mes").select("saldo")
    .eq("cliente_id", v.dados.cliente_id).eq("mes_referencia", v.dados.mes).maybeSingle();
  const saldo = Number(linha?.saldo ?? 0);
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
