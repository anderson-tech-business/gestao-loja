// Edge Function: criar, remover usuários e redefinir senha.
// A chave service_role existe só aqui (variável automática do Supabase), nunca no app da Vercel.
// Toda chamada confere, com o token de quem chamou, se é admin ativo em public.perfis.
import { createClient } from "npm:@supabase/supabase-js@2";

const MODULOS = ["vendas", "fiado", "caixa", "saidas", "produtos", "analises"];
const NIVEIS = ["ver", "editar", "lancar"];

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

function limparPermissoes(p: unknown): Record<string, string> {
  const saida: Record<string, string> = {};
  if (p && typeof p === "object") {
    for (const [k, v] of Object.entries(p as Record<string, unknown>)) {
      if (!MODULOS.includes(k) || typeof v !== "string" || !NIVEIS.includes(v)) continue;
      if (v === "lancar" && k !== "caixa" && k !== "vendas") continue; // "só lançar" existe apenas no Caixa e em Vendas
      saida[k] = k === "analises" ? "ver" : v;
    }
  }
  return saida;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const servico = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // Quem está chamando?
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: quem } = await servico.auth.getUser(token);
  if (!quem.user) return resposta({ erro: "Não autenticado" }, 401);
  // Exige sessão confirmada com o app autenticador (AAL2). O token já foi validado acima.
  try {
    const carga = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (carga.aal !== "aal2") return resposta({ erro: "Confirme o código do autenticador" }, 403);
  } catch { return resposta({ erro: "Não autenticado" }, 401); }
  const { data: perfil } = await servico.from("perfis").select("admin, ativo").eq("user_id", quem.user.id).maybeSingle();
  if (!perfil?.admin || !perfil.ativo) return resposta({ erro: "Só administradores podem gerenciar usuários" }, 403);

  let corpo: Record<string, unknown>;
  try { corpo = await req.json(); } catch { return resposta({ erro: "Corpo inválido" }, 400); }
  const acao = corpo.acao;

  if (acao === "criar") {
    const email = String(corpo.email ?? "").trim().toLowerCase();
    const senha = String(corpo.senha ?? "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return resposta({ erro: "E-mail inválido" }, 400);
    if (senha.length < 8) return resposta({ erro: "A senha precisa ter pelo menos 8 caracteres" }, 400);
    const { data, error } = await servico.auth.admin.createUser({ email, password: senha, email_confirm: true });
    if (error || !data.user) return resposta({ erro: error?.message.includes("already") ? "Já existe um usuário com esse e-mail" : "Não foi possível criar o usuário" }, 400);
    // O gatilho criou o perfil vazio; completa nome e permissões.
    await servico.from("perfis").update({
      nome: String(corpo.nome ?? "").trim().slice(0, 80) || null,
      admin: corpo.admin === true,
      permissoes: limparPermissoes(corpo.permissoes),
    }).eq("user_id", data.user.id);
    return resposta({ ok: true, user_id: data.user.id });
  }

  const alvo = String(corpo.user_id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(alvo)) return resposta({ erro: "Usuário inválido" }, 400);

  if (acao === "remover") {
    if (alvo === quem.user.id) return resposta({ erro: "Você não pode remover a si mesma" }, 400);
    const { error } = await servico.auth.admin.deleteUser(alvo);
    return error ? resposta({ erro: "Não foi possível remover" }, 400) : resposta({ ok: true });
  }

  if (acao === "redefinir_senha") {
    const senha = String(corpo.senha ?? "");
    if (senha.length < 8) return resposta({ erro: "A senha precisa ter pelo menos 8 caracteres" }, 400);
    const { error } = await servico.auth.admin.updateUserById(alvo, { password: senha });
    return error ? resposta({ erro: "Não foi possível trocar a senha" }, 400) : resposta({ ok: true });
  }

  if (acao === "zerar_mfa") {
    if (alvo === quem.user.id) return resposta({ erro: "Você não pode zerar o próprio autenticador" }, 400);
    const { data, error } = await servico.auth.admin.mfa.listFactors({ userId: alvo });
    if (error) return resposta({ erro: "Não foi possível zerar" }, 400);
    for (const f of data?.factors ?? []) await servico.auth.admin.mfa.deleteFactor({ id: f.id, userId: alvo });
    return resposta({ ok: true });
  }

  return resposta({ erro: "Ação desconhecida" }, 400);
});
