import { Enviar, Formulario } from "@/components/formulario";
import { Cartao, Titulo } from "@/components/ui";
import { IDS, PROVEDORES, ordemProvedores } from "@/lib/ia/config";
import { exigirAdmin } from "@/lib/permissoes";
import { testarIa } from "./actions";

export const metadata = { title: "Configurações — Gestão da Loja" };

export default async function ConfiguracoesPage() {
  const { sb } = await exigirAdmin();
  const { data } = await sb.rpc("uso_ia_hoje");
  const uso = new Map(((data ?? []) as { provedor: string; total: number; sucessos: number }[]).map((u) => [u.provedor, u]));
  const visao = ordemProvedores("visao");
  const chat = ordemProvedores("chat");
  const posicao = (lista: typeof visao, id: string) => {
    const i = lista.findIndex((p) => p.id === id);
    return i < 0 ? "—" : `${i + 1}º · ${lista[i].modelo}`;
  };

  return (
    <>
      <Titulo>Configurações</Titulo>
      <Cartao titulo="Uso de IA hoje">
        <p className="mb-3 text-sm text-stone-600">
          A leitura de boletos e notas e o assistente usam provedores gratuitos, em ordem. Se um falhar ou chegar ao limite do dia, o próximo assume sozinho.
          As chaves ficam só no servidor (variáveis de ambiente na Vercel).
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-stone-600">
              <tr><th className="py-2 pr-3">Provedor</th><th className="pr-3">Chave</th><th className="pr-3">Leitura de documentos</th><th className="pr-3">Assistente</th><th className="pr-3 text-right">Chamadas hoje</th><th className="pr-3 text-right">Com sucesso</th><th className="text-right">Limite/dia</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {IDS.map((id) => {
                const u = uso.get(id);
                const lim = [...visao, ...chat].find((p) => p.id === id)?.limite;
                const temChave = Boolean(process.env[PROVEDORES[id].chave]?.trim());
                return (
                  <tr key={id}>
                    <td className="py-2 pr-3 font-medium">{PROVEDORES[id].nome}</td>
                    <td className="pr-3">{temChave ? "configurada" : <span className="text-stone-500">sem chave</span>}</td>
                    <td className="pr-3">{posicao(visao, id)}</td>
                    <td className="pr-3">{posicao(chat, id)}</td>
                    <td className="pr-3 text-right tabular-nums">{Number(u?.total ?? 0)}</td>
                    <td className="pr-3 text-right tabular-nums">{Number(u?.sucessos ?? 0)}</td>
                    <td className="text-right tabular-nums">{lim ?? "sem limite"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Formulario acao={testarIa} limparAoSalvar={false} className="mt-4 max-w-xl">
          <Enviar variante="secundario">Testar provedores agora</Enviar>
        </Formulario>
      </Cartao>
    </>
  );
}
