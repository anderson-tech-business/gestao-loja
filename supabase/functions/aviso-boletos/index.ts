// Edge Function: e-mail diário com os boletos vencidos, de hoje e de amanhã.
// Quem chama é o agendamento do banco (public.chamar_aviso_boletos), com um segredo próprio no cabeçalho.
// Publicar com --no-verify-jwt: a proteção é o segredo AVISO_SEGREDO. Passos em docs/setup.md.
import { createClient } from "npm:@supabase/supabase-js@2";

type Boleto = { descricao: string; valor: number; vencimento: string };

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (d: string) => d.split("-").reverse().join("/");

/** Compara sem revelar, pelo tempo, quantos caracteres estão certos. */
async function igual(a: string, b: string) {
  const hash = async (t: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
  const [x, y] = [await hash(a), await hash(b)];
  return x.reduce((dif, v, i) => dif | (v ^ y[i]), 0) === 0;
}

function montarTexto(boletos: Boleto[], hoje: string) {
  const grupos: [string, Boleto[]][] = [
    ["VENCIDOS", boletos.filter((b) => b.vencimento < hoje)],
    ["VENCEM HOJE", boletos.filter((b) => b.vencimento === hoje)],
    ["VENCEM AMANHÃ", boletos.filter((b) => b.vencimento > hoje)],
  ];
  return grupos.filter(([, l]) => l.length).map(([titulo, l]) =>
    `${titulo} (${brl(l.reduce((a, b) => a + Number(b.valor), 0))})\n${l.map((b) => `- ${b.descricao}: ${brl(Number(b.valor))}, ${dataBR(b.vencimento)}`).join("\n")}`).join("\n\n");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  const segredo = Deno.env.get("AVISO_SEGREDO") ?? "";
  if (!segredo || !(await igual(req.headers.get("x-aviso-segredo") ?? "", segredo))) return resposta({ erro: "Não autorizado" }, 401);
  const chave = Deno.env.get("RESEND_API_KEY"), remetente = Deno.env.get("AVISO_REMETENTE");
  if (!chave || !remetente) return resposta({ erro: "Faltam RESEND_API_KEY e AVISO_REMETENTE" }, 500);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const dia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  const hoje = dia(new Date()), amanha = dia(new Date(Date.now() + 86_400_000));
  const [boletos, perfis] = await Promise.all([
    sb.from("boletos").select("descricao, valor, vencimento").eq("pago", false).lte("vencimento", amanha).order("vencimento"),
    sb.from("perfis").select("user_id, email, admin, permissoes").eq("ativo", true).eq("aviso_boletos", true),
  ]);
  if (boletos.error || perfis.error) return resposta({ erro: "Falha ao ler os dados" }, 500);
  // Só recebe quem ainda pode ver Saídas.
  const destinos = perfis.data.filter((p) => p.admin || ["ver", "editar"].includes(p.permissoes?.saidas));
  if (!boletos.data.length || !destinos.length) return resposta({ ok: true, enviados: 0 });

  const total = boletos.data.reduce((a, b) => a + Number(b.valor), 0);
  const text = `${montarTexto(boletos.data, hoje)}\n\nTotal: ${brl(total)}\n\nPara deixar de receber, desligue o aviso em Perfil, no sistema da loja.`;
  let enviados = 0;
  for (const p of destinos) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // A mesma chave no mesmo dia não envia duas vezes.
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json", "Idempotency-Key": `aviso-boletos/${hoje}/${p.user_id}` },
      body: JSON.stringify({ from: remetente, to: [p.email], subject: `Boletos: ${boletos.data.length} a pagar, ${brl(total)}`, text }),
    });
    if (r.ok) enviados += 1; else console.error("Resend recusou o envio:", r.status);
    await new Promise((ok) => setTimeout(ok, 600)); // limite de envios por segundo
  }
  return resposta({ ok: enviados === destinos.length, enviados, destinos: destinos.length }, enviados === destinos.length ? 200 : 502);
});
