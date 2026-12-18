import Link from "next/link";
import { Formulario, Enviar, BotaoAcao } from "@/components/formulario";
import { Abrir, Campo, Cartao, Titulo, inputCls } from "@/components/ui";
import { dataBR } from "@/lib/formato";
import { MODULOS, meuPerfil, pode, type Perfil } from "@/lib/permissoes";
import { exigirUsuario } from "@/lib/supabase/server";
import { alternarAviso, criarUsuario, redefinirSenha, removerUsuario, salvarMeuNome, salvarPermissoes, trocarMinhaSenha, zerarAutenticador } from "./actions";

export const metadata = { title: "Perfil — Gestão da Loja" };

export default async function PerfilPage() {
  const perfil = await meuPerfil();
  const { sb } = await exigirUsuario();
  const usuarios = perfil.admin
    ? ((await sb.from("perfis").select("user_id, email, nome, admin, ativo, permissoes, criado_em").order("email")).data ?? []) as (Perfil & { criado_em: string })[]
    : [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Titulo>Perfil</Titulo>
        {perfil.admin && <span className="flex flex-wrap gap-2"><Link href="/historico" className="min-h-10 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-50">Histórico e lixeira ›</Link><Link href="/configuracoes" className="min-h-10 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium hover:bg-stone-50">Configurações e uso de IA ›</Link></span>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Cartao titulo="Meus dados">
          <p className="mb-3 text-sm text-stone-600">{perfil.email} · {perfil.admin ? "Administradora" : "Usuário"}</p>
          <Formulario acao={salvarMeuNome} limparAoSalvar={false}>
            <Campo rotulo="Nome"><input name="nome" defaultValue={perfil.nome ?? ""} maxLength={80} className={inputCls} /></Campo>
            <Enviar>Salvar nome</Enviar>
          </Formulario>
          {pode(perfil, "saidas") && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-4 text-sm">
              <span><b>Aviso de boletos por e-mail</b><span className="block text-xs text-stone-600">Todo dia às 7h, se houver boleto vencido, de hoje ou de amanhã. Só funciona depois de configurar o envio (docs/setup.md).</span></span>
              <BotaoAcao acao={alternarAviso} campos={{ ligar: perfil.aviso_boletos ? "0" : "1" }}>{perfil.aviso_boletos ? "Desligar" : "Ligar"}</BotaoAcao>
            </div>
          )}
        </Cartao>
        <Cartao titulo="Trocar minha senha">
          <Formulario acao={trocarMinhaSenha}>
            <Campo rotulo="Nova senha (mínimo 8)"><input name="senha" type="password" autoComplete="new-password" minLength={8} required className={inputCls} /></Campo>
            <Campo rotulo="Repita a nova senha"><input name="confirmar" type="password" autoComplete="new-password" minLength={8} required className={inputCls} /></Campo>
            <Campo rotulo="Código do app autenticador"><input name="codigo" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required className={`${inputCls} tracking-[0.3em]`} /></Campo>
            <p className="text-xs text-stone-600">Por segurança, a troca de senha pede o código de 6 números do app.</p>
            <Enviar>Trocar senha</Enviar>
          </Formulario>
        </Cartao>
      </div>

      {perfil.admin && (
        <>
          <Cartao titulo="Novo usuário">
            <Formulario acao={criarUsuario}>
              <div className="grid gap-3 md:grid-cols-3">
                <Campo rotulo="E-mail"><input name="email" type="email" required autoComplete="off" className={inputCls} /></Campo>
                <Campo rotulo="Nome"><input name="nome" maxLength={80} className={inputCls} /></Campo>
                <Campo rotulo="Senha inicial (mínimo 8)"><input name="senha" type="text" minLength={8} required autoComplete="off" className={inputCls} /></Campo>
              </div>
              <EditorPermissoes />
              <Enviar>Criar usuário</Enviar>
            </Formulario>
          </Cartao>

          <Cartao titulo={`Usuários (${usuarios.length})`}>
            <ul className="divide-y divide-stone-200">
              {usuarios.map((u) => (
                <li key={u.user_id} className="py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-semibold">{u.nome || u.email}{u.nome && <span className="font-normal text-stone-600"> · {u.email}</span>}</p>
                    <p className="text-sm text-stone-600">
                      {u.admin ? "Administradora" : resumo(u)}{!u.ativo && " · desativado"} · desde {dataBR(u.criado_em.slice(0, 10))}
                    </p>
                  </div>
                  <Abrir rotulo="Editar permissões">
                    <Formulario acao={salvarPermissoes} limparAoSalvar={false}>
                      <input type="hidden" name="user_id" value={u.user_id} />
                      <EditorPermissoes atual={u} />
                      <label className="flex min-h-10 items-center gap-2 text-sm">
                        <input type="checkbox" name="ativo" defaultChecked={u.ativo} className="size-5" /> Acesso ativo (desmarque para bloquear sem apagar)
                      </label>
                      <Enviar>Salvar permissões</Enviar>
                    </Formulario>
                    {u.user_id !== perfil.user_id && (
                      <div className="mt-4 grid gap-3 border-t border-stone-200 pt-4 md:grid-cols-2">
                        <Formulario acao={redefinirSenha}>
                          <input type="hidden" name="user_id" value={u.user_id} />
                          <Campo rotulo="Nova senha para este usuário"><input name="senha" type="text" minLength={8} required autoComplete="off" className={inputCls} /></Campo>
                          <Enviar variante="secundario">Redefinir senha</Enviar>
                        </Formulario>
                        <div className="flex flex-wrap items-end gap-2 self-end">
                          <BotaoAcao acao={zerarAutenticador} campos={{ user_id: u.user_id }}
                            confirmar={`Zerar o autenticador de ${u.email}? No próximo acesso a pessoa vai cadastrar um novo app.`}>Zerar autenticador</BotaoAcao>
                          <BotaoAcao acao={removerUsuario} campos={{ user_id: u.user_id }} variante="perigo"
                            confirmar={`Remover ${u.email}? A pessoa perde o acesso e isso não pode ser desfeito.`}>Remover usuário</BotaoAcao>
                        </div>
                      </div>
                    )}
                  </Abrir>
                </li>
              ))}
            </ul>
          </Cartao>
        </>
      )}
    </>
  );
}

function resumo(u: Perfil) {
  const nome = { ver: "vê", editar: "edita", lancar: "só lança" } as const;
  const partes = MODULOS.filter((m) => u.permissoes[m.chave]).map((m) => `${m.rotulo} (${nome[u.permissoes[m.chave]!]})`);
  return partes.length ? partes.join(", ") : "sem abas liberadas";
}

/** Seleção de nível por aba + administradora. */
function EditorPermissoes({ atual }: { atual?: Perfil }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-semibold">O que esta pessoa pode acessar</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {MODULOS.map((m) => (
          <Campo key={m.chave} rotulo={m.rotulo}>
            <select name={`perm_${m.chave}`} defaultValue={atual?.permissoes[m.chave] ?? ""} className={inputCls}>
              <option value="">Sem acesso</option>
              {"lancar" in m && <option value="lancar">{m.lancar}</option>}
              <option value="ver">Só ver</option>
              {m.chave !== "analises" && <option value="editar">Ver e editar</option>}
            </select>
          </Campo>
        ))}
      </div>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" name="admin" defaultChecked={atual?.admin} className="size-5" /> Administradora (acesso total e gerencia usuários)
      </label>
    </fieldset>
  );
}
