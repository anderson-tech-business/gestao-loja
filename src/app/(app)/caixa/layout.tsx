import type { ReactNode } from "react";
import { SomenteLeitura } from "@/components/somente-leitura";
import { Cartao, Titulo } from "@/components/ui";
import { hojeISO } from "@/lib/formato";
import { exigirModulo, meuPerfil, pode } from "@/lib/permissoes";
import { FormDia } from "./dia/[data]/form-dia";

// Sem permissão: volta ao Início. Só "ver": formulários desativados. Só "lançar": apenas o formulário, sem nenhum valor.
export default async function Layout({ children }: { children: ReactNode }) {
  const perfil = await meuPerfil();
  if (!pode(perfil, "caixa") && pode(perfil, "caixa", "lancar")) {
    return (
      <>
        <Titulo>Lançar caixa</Titulo>
        <Cartao titulo="Caixa do dia">
          <p className="mb-3 text-sm text-stone-600">Preencha os valores do fechamento e salve. Depois de salvo, o dia não pode ser alterado por aqui; para corrigir, fale com a administradora.</p>
          <FormDia data={hojeISO()} valores={{}} cego />
        </Cartao>
      </>
    );
  }
  await exigirModulo("caixa");
  return <SomenteLeitura ativo={!pode(perfil, "caixa", "editar")} aba="Caixa">{children}</SomenteLeitura>;
}
