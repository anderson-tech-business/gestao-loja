import type { ReactNode } from "react";
import { SomenteLeitura } from "@/components/somente-leitura";
import { exigirModulo, pode } from "@/lib/permissoes";

// Sem permissão de ver: volta ao Início. Só "ver": formulários desativados (o banco também recusa).
export default async function Layout({ children }: { children: ReactNode }) {
  const { perfil } = await exigirModulo("saidas");
  return <SomenteLeitura ativo={!pode(perfil, "saidas", "editar")} aba="Saídas">{children}</SomenteLeitura>;
}
