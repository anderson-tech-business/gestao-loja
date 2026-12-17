import type { ReactNode } from "react";
import { exigirModulo } from "@/lib/permissoes";
import { AbasAnalise } from "./abas";

// Sem permissão de ver: volta ao Início. As abas ficam acima de cada seção.
export default async function Layout({ children }: { children: ReactNode }) {
  await exigirModulo("analises");
  return (
    <>
      <AbasAnalise />
      {children}
    </>
  );
}
