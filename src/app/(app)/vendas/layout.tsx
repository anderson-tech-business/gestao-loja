import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { meuPerfil, pode } from "@/lib/permissoes";

// Entra quem vê Vendas e quem só vende (nível "lancar"); cada página mostra só o que o nível permite.
export default async function Layout({ children }: { children: ReactNode }) {
  const perfil = await meuPerfil();
  if (!pode(perfil, "vendas") && !pode(perfil, "vendas", "lancar")) redirect("/?sem_acesso=vendas");
  return <>{children}</>;
}
