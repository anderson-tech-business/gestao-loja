import Link from "next/link";
import { BotaoAcao } from "@/components/formulario";
import { Cartao, Titulo, Vazio, Voltar, inputCls } from "@/components/ui";
import { brl, plural, telefoneBR, texto } from "@/lib/formato";
import { padraoBusca } from "@/lib/normalizar";
import { exigirUsuario } from "@/lib/supabase/server";
import { juntarClientes } from "../actions";

export const metadata = { title: "Cadastros de clientes — Gestão da Loja" };

type Par = { id_a: number; nome_a: string; id_b: number; nome_b: string };

export default async function ClientesPage({ searchParams }: PageProps<"/fiado/clientes">) {
  const q = texto((await searchParams).q);
  const { sb } = await exigirUsuario();
  let consulta = sb.from("clientes").select("id, nome, telefone, limite_fiado", { count: "exact" }).order("nome").limit(300);
  if (q) consulta = consulta.ilike("nome_normalizado", padraoBusca(q));
  const [{ data: clientes, count }, { data: pares }] = await Promise.all([consulta, sb.rpc("clientes_parecidos")]);
  const parecidos = (pares ?? []) as Par[];

  return (
    <>
      <Titulo acao={<Voltar href="/fiado" />}>Cadastros</Titulo>
      {parecidos.length > 0 && (
        <Cartao titulo={`Nomes parecidos (${parecidos.length})`}>
          <p className="mb-2 text-sm text-stone-700">Se for a mesma pessoa, escolha qual nome fica. Fiados, pagamentos e vendas do outro passam para ele. Se forem pessoas diferentes, não faça nada.</p>
          <ul className="divide-y divide-stone-200 text-sm">
            {parecidos.map((p) => (
              <li key={`${p.id_a}-${p.id_b}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><Link href={`/fiado/cliente/${p.id_a}`} className="text-marca-800 hover:underline">{p.nome_a}</Link> e <Link href={`/fiado/cliente/${p.id_b}`} className="text-marca-800 hover:underline">{p.nome_b}</Link></span>
                <span className="flex flex-wrap gap-2">
                  {[[p.id_a, p.nome_a, p.id_b, p.nome_b], [p.id_b, p.nome_b, p.id_a, p.nome_a]].map(([destino, fica, origem, sai]) => (
                    <BotaoAcao key={destino} acao={juntarClientes} campos={{ destino, origem }}
                      confirmar={`Juntar ${sai} em ${fica}? O cadastro ${sai} deixa de existir e não dá para separar depois.`}>Fica {fica}</BotaoAcao>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Cartao>
      )}
      <form className="flex gap-2" action="/fiado/clientes">
        <input name="q" defaultValue={q} placeholder="Buscar cliente" className={inputCls} aria-label="Buscar cliente" />
        <button className="rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Buscar</button>
      </form>
      <Cartao titulo={plural(count ?? 0, "cliente")}>
        {(clientes ?? []).length === 0 ? <Vazio>Nenhum cliente encontrado.</Vazio> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {(clientes ?? []).map((c) => (
              <li key={c.id}>
                <Link href={`/fiado/cliente/${c.id}`} className="-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 hover:bg-stone-50">
                  <span className="font-medium">{c.nome}</span>
                  <span className="text-right text-xs text-stone-600">{telefoneBR(c.telefone) || "sem telefone"}{c.limite_fiado !== null && ` · limite ${brl(c.limite_fiado)}`}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {(count ?? 0) > 300 && <p className="mt-2 text-xs text-stone-600">Mostrando os 300 primeiros. Use a busca.</p>}
      </Cartao>
    </>
  );
}
