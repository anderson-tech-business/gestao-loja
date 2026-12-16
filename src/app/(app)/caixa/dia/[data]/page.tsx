import Link from "next/link";
import { notFound } from "next/navigation";
import { BotaoAcao } from "@/components/formulario";
import { Cartao, Titulo } from "@/components/ui";
import { dataBR } from "@/lib/formato";
import { exigirUsuario } from "@/lib/supabase/server";
import { excluirDia } from "../../actions";
import { FormDia } from "./form-dia";

export default async function DiaPage({ params }: PageProps<"/caixa/dia/[data]">) {
  const { data } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) notFound();
  const { sb } = await exigirUsuario();
  const { data: dia } = await sb.from("caixa_dias")
    .select("abertura, dinheiro, cartao, pix, fiado, saida, sistema, pg_fiado, sangria, observacao")
    .eq("data", data).maybeSingle();

  return (
    <>
      <Titulo acao={<Link href={`/caixa?mes=${data.slice(0, 7)}`} className="text-sm text-stone-500">‹ voltar</Link>}>
        Caixa de {dataBR(data)}
      </Titulo>
      <Cartao titulo={dia ? "Editar lançamento" : "Novo lançamento"}
        acao={dia && <BotaoAcao acao={excluirDia} campos={{ data }} variante="perigo" confirmar="Excluir o caixa deste dia?">Excluir</BotaoAcao>}>
        <FormDia data={data} valores={dia ? Object.fromEntries(Object.entries(dia).map(([k, v]) => [k, v as number | string | null])) : {}} />
      </Cartao>
    </>
  );
}
