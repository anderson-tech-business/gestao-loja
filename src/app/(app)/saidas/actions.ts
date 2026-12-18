"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { erroBanco, falha, sucesso, validar, zData, zId, zTexto, zValor, type Estado } from "@/lib/acao";
import { exigirModulo } from "@/lib/permissoes";
import { brl, hojeISO, limitesMes, plural } from "@/lib/formato";

const atualizar = () => { revalidatePath("/saidas", "layout"); revalidatePath("/", "layout"); };

const schemaBoleto = z.object({
  id: zId.optional().or(z.literal("").transform(() => undefined)),
  descricao: zTexto("a descrição", 200),
  valor: zValor({ min: 0.01 }),
  vencimento: zData,
  pago: z.string().optional(),
  quantidade: z.coerce.number().int().min(1).max(24).optional(),
  datas: z.array(z.string()).optional(),
  valores: z.array(z.string()).optional(),
});

export async function salvarBoleto(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schemaBoleto, fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const pago = v.dados.pago === "on";
  // Na edição, um boleto que já estava pago mantém a data real do pagamento.
  let pagoEm: string | null = pago ? hojeISO() : null;
  if (pago && v.dados.id) {
    const { data: atual } = await sb.from("boletos").select("pago, pago_em").eq("id", v.dados.id).maybeSingle();
    if (atual?.pago && atual.pago_em) pagoEm = atual.pago_em;
  }
  const descricao = v.dados.descricao.replace(/\s+/g, " ");
  if (!v.dados.id) {
    const n = v.dados.quantidade ?? 1;
    const datas = v.dados.datas ?? [v.dados.vencimento];
    const valores = (v.dados.valores ?? [String(v.dados.valor)]).map((s) => Number(s.replaceAll(".", "").replace(",", ".")));
    if (datas.length !== n || datas.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)))) return falha("Informe uma data válida para cada parcela.");
    if (valores.length !== n || valores.some((x) => !Number.isFinite(x) || x <= 0)) return falha("Informe um valor válido para cada parcela.");
    const centavos = valores.map((x) => Math.round(x * 100));
    if (centavos.reduce((a, b) => a + b, 0) !== Math.round(v.dados.valor * 100)) return falha("A soma das parcelas deve ser igual ao valor total.");
    const grupoId = n > 1 ? crypto.randomUUID() : null;
    const linhas = datas.map((vencimento, i) => ({ descricao: `${descricao} · Parcela ${i + 1}/${n}`, valor: centavos[i] / 100, vencimento, pago: false, pago_em: null, grupo_id: grupoId, parcela_numero: i + 1, parcelas_total: n }));
    const { error } = await sb.from("boletos").insert(linhas);
    if (error) return falha(erroBanco(error));
    atualizar();
    return sucesso(`${plural(n, "boleto inserido", "boletos inseridos")} (${brl(v.dados.valor)} no total).`);
  }
  const linha = { descricao, valor: v.dados.valor, vencimento: v.dados.vencimento, pago, pago_em: pagoEm };
  const { error } = await sb.from("boletos").update(linha).eq("id", v.dados.id);
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso(v.dados.id ? "Boleto atualizado." : `Boleto de ${brl(v.dados.valor)} inserido.`);
}

export async function alternarPagoBoleto(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId, pago: z.enum(["0", "1"]) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const pago = v.dados.pago === "1";
  const { error } = await sb.from("boletos").update({ pago, pago_em: pago ? hojeISO() : null }).eq("id", v.dados.id);
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso(pago ? "Marcado como pago." : "Marcado como não pago.");
}

export async function excluirBoleto(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const { error } = await sb.from("boletos").delete().eq("id", v.dados.id);
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso("Boleto excluído.");
}

// ---------------------------------------------------------------- gastos fixos
const schemaFixo = z.object({
  id: zId.optional().or(z.literal("").transform(() => undefined)),
  descricao: zTexto("a descrição", 120),
  valor: zValor(),
  dia_vencimento: z.coerce.number().int().min(1, "Dia entre 1 e 31").max(31, "Dia entre 1 e 31"),
  ativo: z.string().optional(),
});

export async function salvarGastoFixo(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(schemaFixo, fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const linha = { descricao: v.dados.descricao, valor: v.dados.valor, dia_vencimento: v.dados.dia_vencimento, ativo: v.dados.id ? v.dados.ativo === "on" : true };
  const { error } = v.dados.id
    ? await sb.from("gastos_fixos").update(linha).eq("id", v.dados.id)
    : await sb.from("gastos_fixos").insert(linha);
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso("Gasto fixo salvo.");
}

/** Cria os lançamentos do mês a partir do cadastro (ativos), sem duplicar. */
export async function gerarFixosMes(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const { data: fixos, error } = await sb.from("gastos_fixos").select("id, valor, dia_vencimento").eq("ativo", true);
  if (error) return falha(erroBanco(error));
  const { fim } = limitesMes(v.dados.mes);
  const ultimoDia = Number(fim.slice(8));
  const linhas = (fixos ?? []).map((f) => ({
    gasto_fixo_id: f.id, mes: `${v.dados.mes}-01`, valor: f.valor,
    vencimento: `${v.dados.mes}-${String(Math.min(f.dia_vencimento, ultimoDia)).padStart(2, "0")}`,
  }));
  // ignoreDuplicates = ON CONFLICT DO NOTHING: o retorno traz só as linhas criadas agora.
  const r = await sb.from("gastos_fixos_mes").upsert(linhas, { onConflict: "gasto_fixo_id,mes", ignoreDuplicates: true }).select("id");
  if (r.error) return falha(erroBanco(r.error));
  atualizar();
  const novos = r.data?.length ?? 0;
  if (novos === 0) return sucesso("Os gastos fixos deste mês já estavam lançados.");
  return sucesso(`${plural(novos, "gasto fixo lançado", "gastos fixos lançados")} no mês.`);
}

export async function salvarFixoMes(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId, valor: zValor(), pago: z.enum(["0", "1"]).optional() }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const mudar: { valor: number; pago?: boolean } = { valor: v.dados.valor };
  if (v.dados.pago) mudar.pago = v.dados.pago === "1";
  const { error } = await sb.from("gastos_fixos_mes").update(mudar).eq("id", v.dados.id);
  if (error) return falha(erroBanco(error));
  atualizar();
  return sucesso("Atualizado.");
}
