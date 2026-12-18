import Link from "next/link";
import { Abrir, Cartao, Kpi, Kpis, LinkBotao, SeletorMes, Titulo, Vazio, corReceber, inputCls } from "@/components/ui";
import { fiadoAReceber } from "@/lib/consultas";
import { brl, hojeISO, mesParam, nomeMes, plural, texto } from "@/lib/formato";
import { padraoBusca } from "@/lib/normalizar";
import { exigirUsuario } from "@/lib/supabase/server";
import { FormFiado } from "./form-fiado";

type Linha = { cliente_id: number; nome: string; mes_referencia: string; total_fiado: number; total_pago: number; saldo: number };

export default async function FiadoPage({ searchParams }: PageProps<"/fiado">) {
  const sp = await searchParams;
  const mes = mesParam(sp.mes);
  const q = texto(sp.q);
  const { sb } = await exigirUsuario();

  const [aReceber, { data: doMes }, { data: clientes }, busca] = await Promise.all([
    fiadoAReceber(),
    sb.from("v_fiado_cliente_mes").select("cliente_id, nome, mes_referencia, total_fiado, total_pago, saldo")
      .eq("mes_referencia", `${mes}-01`).order("saldo", { ascending: false }).returns<Linha[]>(),
    sb.from("clientes").select("nome").order("nome"),
    q ? sb.from("v_fiado_cliente_mes").select("cliente_id, nome, mes_referencia, total_fiado, total_pago, saldo")
      .ilike("nome_normalizado", padraoBusca(q)).order("nome").order("mes_referencia").returns<Linha[]>() : null,
  ]);

  const linhas = doMes ?? [];
  const devendo = linhas.filter((l) => Number(l.saldo) > 0);
  const totalSaldo = devendo.reduce((a, l) => a + Number(l.saldo), 0);

  const porCliente = new Map<number, { nome: string; meses: Linha[]; total: number }>();
  for (const l of busca?.data ?? []) {
    const c = porCliente.get(l.cliente_id) ?? { nome: l.nome, meses: [], total: 0 };
    c.meses.push(l);
    c.total += Number(l.saldo);
    porCliente.set(l.cliente_id, c);
  }

  return (
    <>
      <Titulo acao={<span className="flex flex-wrap gap-2"><LinkBotao href="/fiado/cobranca" variante="secundario">Cobrar clientes</LinkBotao><LinkBotao href="/fiado/clientes" variante="secundario">Cadastros</LinkBotao></span>}>Fiado</Titulo>

      <Abrir rotulo="+ Lançar fiado" aberto>
        <FormFiado clientes={(clientes ?? []).map((c) => c.nome)} hoje={hojeISO()} />
      </Abrir>

      <form className="flex gap-2" action="/fiado">
        <input type="hidden" name="mes" value={mes} />
        <input name="q" defaultValue={q} placeholder="Buscar cliente (ex.: daniel)" className={inputCls} aria-label="Buscar cliente" />
        <button className="rounded-lg bg-stone-800 px-4 text-sm font-medium text-white">Buscar</button>
      </form>

      {q && (
        <Cartao titulo={`Resultado para “${q}”`} acao={<Link href={`/fiado?mes=${mes}`} className="text-sm text-stone-600">limpar</Link>}>
          {porCliente.size === 0 ? <Vazio>Nenhum cliente encontrado.</Vazio> : (
            <div className="grid gap-3">
              {[...porCliente.entries()].map(([id, c]) => (
                <div key={id} className="rounded-lg border border-stone-200 p-3">
                  <div className="flex justify-between font-medium">
                    <Link href={`/fiado/cliente/${id}`} className="text-marca-800 underline-offset-2 hover:underline">{c.nome}</Link>
                    <span className={c.total > 0 ? corReceber : "text-emerald-700"}>Total: {brl(c.total)}</span>
                  </div>
                  <ul className="mt-2 grid gap-1 text-sm">
                    {c.meses.map((m) => (
                      <li key={m.mes_referencia} className="flex justify-between text-stone-600">
                        <span>{nomeMes(m.mes_referencia)}</span>
                        <span className="tabular-nums">{brl(m.saldo)}{Number(m.total_pago) > 0 && <span className="text-xs text-stone-400"> (pago {brl(m.total_pago)})</span>}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Cartao>
      )}

      <Kpis>
        <Kpi rotulo="Total a receber" valor={brl(aReceber.total)} detalhe="todos os meses" tom="receber" />
        <Kpi rotulo="Clientes devendo" valor={aReceber.clientes.length} detalhe={aReceber.clientes[0] && `maior: ${aReceber.clientes[0].nome}`} />
        <Kpi rotulo={`Em aberto em ${nomeMes(mes).split(" ")[0].toLowerCase()}`} valor={brl(totalSaldo)} detalhe={plural(devendo.length, "cliente")} />
        <Kpi rotulo="Fiado lançado no mês" valor={brl(linhas.reduce((a, l) => a + Number(l.total_fiado), 0))} />
      </Kpis>

      <Cartao titulo="Quem deve (todos os meses)">
        {aReceber.clientes.length === 0 ? <Vazio>Ninguém devendo.</Vazio> : (
          <>
            <TabelaDevedores clientes={aReceber.clientes.slice(0, 15)} />
            {aReceber.clientes.length > 15 && (
              <details className="mt-2">
                <summary className="inline-flex min-h-10 cursor-pointer items-center text-sm text-marca-800">Ver os outros {aReceber.clientes.length - 15}</summary>
                <TabelaDevedores clientes={aReceber.clientes.slice(15)} />
              </details>
            )}
          </>
        )}
      </Cartao>

      <Cartao titulo={<span>Fiados de {nomeMes(mes)}</span>} acao={<SeletorMes mes={mes} base="/fiado" extra={q ? { q } : {}} />}>
        {linhas.length === 0 ? <Vazio>Nenhum fiado neste mês.</Vazio> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-stone-600">
                <tr><th className="py-2">Cliente</th><th className="n pl-2">Fiado</th><th className="n hidden sm:table-cell">Pago</th><th className="n">Devendo</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {linhas.map((l) => (
                  <tr key={l.cliente_id}>
                    <td className="py-2"><Link href={`/fiado/cliente/${l.cliente_id}`} className="text-marca-800 hover:underline">{l.nome}</Link></td>
                    <td className="n">{brl(l.total_fiado)}</td>
                    <td className="n hidden text-stone-600 sm:table-cell">{brl(l.total_pago)}</td>
                    <td className={`n pl-3 font-medium ${Number(l.saldo) > 0 ? corReceber : "text-emerald-700"}`}>{brl(l.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>
    </>
  );
}

type Devedor = Awaited<ReturnType<typeof fiadoAReceber>>["clientes"][number];

function TabelaDevedores({ clientes }: { clientes: Devedor[] }) {
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-stone-600">
        <tr><th className="py-2">Cliente</th><th className="n hidden sm:table-cell">Meses em aberto</th><th className="n hidden sm:table-cell">Desde</th><th className="n">Deve</th></tr>
      </thead>
      <tbody className="divide-y divide-stone-100">
        {clientes.map((c) => (
          <tr key={c.cliente_id}>
            <td className="py-2"><Link href={`/fiado/cliente/${c.cliente_id}`} className="block text-marca-800 hover:underline">{c.nome}<span className="block text-xs text-stone-600 sm:hidden">{plural(c.meses, "mês", "meses")} em aberto</span></Link></td>
            <td className="n hidden text-stone-600 sm:table-cell">{c.meses}</td>
            <td className="n hidden text-stone-600 sm:table-cell">{nomeMes(c.desde).toLowerCase()}</td>
            <td className={`n pl-3 font-semibold ${corReceber}`}>{brl(c.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
