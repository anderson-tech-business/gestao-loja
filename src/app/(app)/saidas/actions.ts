"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NADA_GRAVADO, erroBanco, falha, sucesso, validar, zData, zId, zTexto, zValor, type Estado } from "@/lib/acao";
import { exigirModulo } from "@/lib/permissoes";
import { brl, dataBR, hojeISO, lerValor, limitesMes, plural } from "@/lib/formato";

const atualizar = () => { revalidatePath("/saidas", "layout"); revalidatePath("/", "layout"); };

const schemaBoleto = z.object({
  id: zId.optional().or(z.literal("").transform(() => undefined)),
  descricao: zTexto("a descrição", 200),
  valor: zValor({ min: 0.01 }),
  vencimento: zData,
  pago: z.string().optional(),
  quantidade: z.coerce.number().int().min(1).max(24).optional(),
  datas: z.unknown().optional(), // lidos com fd.getAll (um por parcela)
  valores: z.unknown().optional(),
  linha_digitavel: z.string().regex(/^\d{44,48}$/).optional().or(z.literal("").transform(() => undefined)),
});

/** Boleto já lançado com esta linha digitável (para avisar antes de gravar). */
async function boletoComLinha(sb: Awaited<ReturnType<typeof exigirModulo>>["sb"], linha: string) {
  const { data } = await sb.from("boletos").select("descricao, valor, vencimento").eq("linha_digitavel", linha).maybeSingle();
  return data as { descricao: string; valor: number; vencimento: string } | null;
}

const msgDuplicado = (b: { descricao: string; valor: number; vencimento: string }) =>
  `Este boleto já foi lançado: ${b.descricao}, ${brl(Number(b.valor))}, vence ${dataBR(b.vencimento)}.`;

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
    const lidasDatas = fd.getAll("datas").map(String);
    const lidosValores = fd.getAll("valores").map(String);
    const datas = lidasDatas.length ? lidasDatas : [v.dados.vencimento];
    const valores = (lidosValores.length ? lidosValores : [String(v.dados.valor)]).map((s) => lerValor(s) ?? Number.NaN);
    if (datas.length !== n || datas.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)))) return falha("Informe uma data válida para cada parcela.");
    if (valores.length !== n || valores.some((x) => !Number.isFinite(x) || x <= 0)) return falha("Informe um valor válido para cada parcela.");
    const centavos = valores.map((x) => Math.round(x * 100));
    if (centavos.reduce((a, b) => a + b, 0) !== Math.round(v.dados.valor * 100)) return falha("A soma das parcelas deve ser igual ao valor total.");
    if (pago && n > 1) return falha("“Já está pago” vale só para boleto de uma parcela. Lance as parcelas e marque na lista as que já foram pagas.");
    const linhaDig = v.dados.linha_digitavel ?? null;
    if (linhaDig) {
      const existe = await boletoComLinha(sb, linhaDig);
      if (existe) return falha(msgDuplicado(existe));
    }
    const grupoId = n > 1 ? crypto.randomUUID() : null;
    const linhas = datas.map((vencimento, i) => ({ descricao: `${descricao} · Parcela ${i + 1}/${n}`, valor: centavos[i] / 100, vencimento, pago, pago_em: pagoEm, grupo_id: grupoId, parcela_numero: i + 1, parcelas_total: n,
      // A linha digitável lida fica na 1ª parcela (é o boleto que estava em mãos).
      linha_digitavel: i === 0 ? linhaDig : null }));
    const { error } = await sb.from("boletos").insert(linhas);
    if (error) return falha(error.code === "23505" && linhaDig ? "Este boleto já foi lançado." : erroBanco(error));
    atualizar();
    return sucesso(`${plural(n, "boleto inserido", "boletos inseridos")} (${brl(v.dados.valor)} no total).`);
  }
  const linha = { descricao, valor: v.dados.valor, vencimento: v.dados.vencimento, pago, pago_em: pagoEm };
  const { data, error } = await sb.from("boletos").update(linha).eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso("Boleto atualizado.");
}

export async function alternarPagoBoleto(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId, pago: z.enum(["0", "1"]) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const pago = v.dados.pago === "1";
  const { data, error } = await sb.from("boletos").update({ pago, pago_em: pago ? hojeISO() : null }).eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso(pago ? "Marcado como pago." : "Marcado como não pago.");
}

export async function excluirBoleto(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const { data, error } = await sb.from("boletos").delete().eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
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
  const { data, error } = v.dados.id
    ? await sb.from("gastos_fixos").update(linha).eq("id", v.dados.id).select("id")
    : await sb.from("gastos_fixos").insert(linha).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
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
  const { data, error } = await sb.from("gastos_fixos_mes").update(mudar).eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso("Atualizado.");
}

/** Tira um gasto fixo do mês (o cadastro continua). */
export async function excluirFixoMes(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ id: zId }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const { data, error } = await sb.from("gastos_fixos_mes").delete().eq("id", v.dados.id).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha(NADA_GRAVADO);
  atualizar();
  return sucesso("Gasto fixo retirado do mês.");
}

/** Desfaz "Lançar fixos do mês": tira os que ainda não foram pagos. */
export async function desfazerFixosMes(_: Estado, fd: FormData): Promise<Estado> {
  const v = validar(z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/) }), fd);
  if ("erro" in v) return falha(v.erro);
  const { sb } = await exigirModulo("saidas", "editar");
  const { data, error } = await sb.from("gastos_fixos_mes").delete().eq("mes", `${v.dados.mes}-01`).eq("pago", false).select("id");
  if (error) return falha(erroBanco(error));
  if (!data?.length) return falha("Não há gasto fixo em aberto neste mês para retirar.");
  atualizar();
  return sucesso(`${plural(data.length, "gasto fixo retirado", "gastos fixos retirados")} do mês.`);
}

// ---------------------------------------------------------------- importar boleto

/** Avisa na tela de conferência se a linha digitável já está lançada. */
export async function verificarBoletoLancado(linha: string): Promise<string | null> {
  if (!/^\d{44,48}$/.test(linha)) return null;
  const { sb } = await exigirModulo("saidas", "editar");
  const existe = await boletoComLinha(sb, linha);
  return existe ? msgDuplicado(existe) : null;
}

const TIPOS_ARQUIVO = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_ARQUIVO = 4 * 1024 * 1024;

const schemaIaBoleto = z.object({
  beneficiario: z.string().nullable().describe("Nome do beneficiário (quem recebe o pagamento)"),
  valor: z.number().nullable().describe("Valor do documento em reais, número com ponto decimal"),
  vencimento: z.string().nullable().describe("Data de vencimento no formato AAAA-MM-DD"),
  linha_digitavel: z.string().nullable().describe("Linha digitável completa, só os números"),
});

export type LeituraIa = { ok: true; descricao: string; valor: number | null; vencimento: string | null; linha: string | null; fonte: string } | { ok: false; erro: string };

/** Último recurso quando não deu para ler o código: pede à IA e confere o que vier. */
export async function lerBoletoComIa(fd: FormData): Promise<LeituraIa> {
  await exigirModulo("saidas", "editar");
  const arquivo = fd.get("arquivo");
  if (!(arquivo instanceof File) || !TIPOS_ARQUIVO.includes(arquivo.type)) return { ok: false, erro: "Envie uma foto (JPG/PNG) ou um PDF." };
  if (arquivo.size > MAX_ARQUIVO) return { ok: false, erro: "Arquivo grande demais (máximo 4 MB)." };
  const { lerDocumento, IaIndisponivel } = await import("@/lib/ia");
  const { lerBoleto } = await import("@/lib/boleto");
  try {
    const base64 = Buffer.from(await arquivo.arrayBuffer()).toString("base64");
    const r = await lerDocumento({ base64, mime: arquivo.type }, schemaIaBoleto,
      "Este arquivo é um boleto bancário brasileiro. Extraia beneficiário, valor, vencimento e a linha digitável. Use null no que não conseguir ler; não invente.");
    // Se a IA trouxe uma linha digitável válida, valor e vencimento saem dela (mais confiável).
    const conferida = r.dados.linha_digitavel ? lerBoleto(r.dados.linha_digitavel, hojeISO()) : null;
    const dataOk = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : null);
    return {
      ok: true,
      descricao: (r.dados.beneficiario ?? "").trim().slice(0, 200),
      valor: conferida?.valor ?? (r.dados.valor && r.dados.valor > 0 ? Math.round(r.dados.valor * 100) / 100 : null),
      vencimento: conferida?.vencimento ?? dataOk(r.dados.vencimento),
      linha: conferida?.linha ?? null,
      fonte: `IA (${r.provedor})${conferida ? " + linha digitável conferida" : ""}`,
    };
  } catch (e) {
    if (e instanceof IaIndisponivel) return { ok: false, erro: "Não consegui ler o boleto automaticamente agora. Preencha à mão ou digite a linha digitável." };
    return { ok: false, erro: "Não consegui ler este arquivo. Preencha à mão." };
  }
}
