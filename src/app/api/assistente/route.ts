import { after, NextResponse } from "next/server";
import { z } from "zod";
import { resumoDoNegocio } from "@/lib/assistente/contexto";
import { janelaMensagens, PROMPT_SISTEMA, tituloDe, type MsgBanco } from "@/lib/assistente/texto";
import { conversar, IaIndisponivel, type Mensagem } from "@/lib/ia";
import { meuPerfil, pode } from "@/lib/permissoes";
import { exigirUsuario } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const corpo = z.object({ conversa_id: z.uuid().nullable().optional(), texto: z.string().trim().min(1).max(4000) });
const INDISPONIVEL = "Assistente indisponível agora, tente em alguns minutos.";

/** Envia uma pergunta ao assistente e devolve a resposta em streaming (texto puro). */
export async function POST(req: Request) {
  const perfil = await meuPerfil();
  // O assistente vê os números de todas as abas: só para quem pode ver Análises.
  if (!pode(perfil, "analises", "ver")) return NextResponse.json({ erro: "Sem acesso ao assistente." }, { status: 403 });
  const v = corpo.safeParse(await req.json().catch(() => null));
  if (!v.success) return NextResponse.json({ erro: "Mensagem inválida." }, { status: 400 });
  const { sb } = await exigirUsuario();

  // Conversa existente (o RLS garante que é do próprio usuário) ou nova.
  let conversa: { id: string; resumo: string | null; resumo_ate: number | null } | null = null;
  if (v.data.conversa_id) {
    const { data } = await sb.from("conversas").select("id, resumo, resumo_ate").eq("id", v.data.conversa_id).maybeSingle();
    conversa = data;
  }
  if (!conversa) {
    const { data, error } = await sb.from("conversas").insert({ titulo: tituloDe(v.data.texto) }).select("id, resumo, resumo_ate").single();
    if (error || !data) return NextResponse.json({ erro: "Não foi possível abrir a conversa." }, { status: 500 });
    conversa = data;
  }
  const conversaId = conversa.id;
  await sb.from("mensagens").insert({ conversa_id: conversaId, papel: "user", conteudo: v.data.texto });

  const { data: ultimas } = await sb.from("mensagens").select("id, papel, conteudo").eq("conversa_id", conversaId).order("id", { ascending: false }).limit(200);
  const historico = ((ultimas ?? []) as MsgBanco[]).reverse();
  const { recentes, paraResumir } = janelaMensagens(historico, conversa.resumo_ate);

  const contexto = [
    PROMPT_SISTEMA,
    conversa.resumo ? `RESUMO DA CONVERSA ATÉ AQUI:\n${conversa.resumo}` : "",
    await resumoDoNegocio(),
  ].filter(Boolean).join("\n\n");

  let resposta: { texto: AsyncIterable<string>; provedor: string; modelo: string };
  try {
    resposta = await conversar(recentes.map((m): Mensagem => ({ role: m.papel, content: m.conteudo })), contexto, true);
  } catch (e) {
    const msg = e instanceof IaIndisponivel ? INDISPONIVEL : "Não foi possível responder agora.";
    return new NextResponse(msg, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Conversa-Id": conversaId } });
  }
  const { texto, provedor, modelo } = resposta;

  let terminou: () => void = () => {};
  const fim = new Promise<void>((ok) => { terminou = ok; });
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      let completo = "";
      try {
        for await (const pedaco of texto) {
          completo += pedaco;
          ctrl.enqueue(enc.encode(pedaco));
        }
      } catch {
        const aviso = "\n\n_(resposta interrompida)_";
        completo += aviso;
        ctrl.enqueue(enc.encode(aviso));
      } finally {
        if (completo.trim()) {
          await sb.from("mensagens").insert({ conversa_id: conversaId, papel: "assistant", conteudo: completo.slice(0, 20000), provedor, modelo });
        }
        await sb.from("conversas").update({ atualizado_em: new Date().toISOString() }).eq("id", conversaId);
        ctrl.close();
        terminou();
      }
    },
  });

  // Depois de responder: resume as mensagens antigas que saíram da janela (economiza a cota grátis).
  if (paraResumir.length) {
    after(async () => {
      await fim;
      try {
        const textoAntigo = paraResumir.map((m) => `${m.papel === "user" ? "Usuário" : "Assistente"}: ${m.conteudo}`).join("\n").slice(0, 12000);
        const r = await conversar([{ role: "user", content: `Resumo anterior:\n${conversa.resumo ?? "(nenhum)"}\n\nNovas mensagens:\n${textoAntigo}` }],
          "Resuma a conversa abaixo em até 10 linhas em português, guardando números, decisões e pedidos do usuário. Responda só com o resumo.", false);
        await sb.from("conversas").update({ resumo: r.texto.slice(0, 4000), resumo_ate: paraResumir[paraResumir.length - 1].id }).eq("id", conversaId);
      } catch { /* tenta de novo na próxima mensagem */ }
    });
  }

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store",
      "X-Conversa-Id": conversaId, "X-Modelo": encodeURIComponent(`${provedor} · ${modelo}`),
    },
  });
}
