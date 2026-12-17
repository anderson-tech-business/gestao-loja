import "server-only";
import { cache } from "react";
import { saldoPorCliente, situacaoBoletos, type SaldoMes } from "./calculos";
import { hojeISO, somarDias } from "./formato";
import { exigirUsuario } from "./supabase/server";

export type BoletoUrgente = { id: number; descricao: string; valor: number; vencimento: string; pago: boolean; observacao: string | null };

/** Boletos não pagos vencidos, de hoje e de amanhã (uma consulta por requisição). */
export const boletosUrgentes = cache(async () => {
  const hoje = hojeISO();
  const { sb } = await exigirUsuario();
  const { data } = await sb.from("boletos").select("id, descricao, valor, vencimento, pago, observacao")
    .eq("pago", false).lte("vencimento", somarDias(hoje, 1))
    .order("vencimento").order("descricao").returns<BoletoUrgente[]>();
  return situacaoBoletos(data ?? [], hoje);
});

/** Quem deve fiado, somando todos os meses. */
export const fiadoAReceber = cache(async () => {
  const { sb } = await exigirUsuario();
  const { data } = await sb.from("v_fiado_cliente_mes").select("cliente_id, nome, mes_referencia, saldo")
    .neq("saldo", 0).limit(5000).returns<SaldoMes[]>();
  const clientes = saldoPorCliente(data ?? []);
  return { clientes, total: clientes.reduce((a, c) => a + c.total, 0) };
});
