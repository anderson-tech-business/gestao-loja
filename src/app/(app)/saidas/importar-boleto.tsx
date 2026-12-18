"use client";

import { useEffect, useRef, useState } from "react";
import { acharBoletoNoTexto, formatarLinha, lerBoleto } from "@/lib/boleto";
import { arquivoParaCanvas, comprimirImagem, lerCodigos, pdfParaCanvas, textoDoPdf } from "@/lib/leitura/navegador";
import { Campo, cn, inputCls } from "@/components/ui";
import { lerBoletoComIa, verificarBoletoLancado } from "./actions";
import { FormBoleto, type BoletoInicial } from "./forms";

const BANCOS: Record<string, string> = {
  "001": "Banco do Brasil", "033": "Santander", "041": "Banrisul", "077": "Inter", "104": "Caixa", "208": "BTG", "237": "Bradesco",
  "260": "Nubank", "336": "C6", "341": "Itaú", "422": "Safra", "748": "Sicredi", "756": "Sicoob",
};

type Lido = BoletoInicial & { fonte: string };

/** Nome do beneficiário no texto do PDF, se aparecer depois de "Beneficiário". */
function beneficiarioNoTexto(texto: string): string {
  const m = texto.match(/benefici[aá]rio\s*(?:final)?\s*[:\-]?\s*([^\n]{3,80})/i);
  return (m?.[1] ?? "").replace(/\s+(CNPJ|CPF|Ag[eê]ncia).*$/i, "").trim();
}

/** Importar boleto: lê sem IA quando dá e sempre mostra a conferência antes de gravar. */
export function ImportarBoleto({ hoje }: { hoje: string }) {
  const [estado, setEstado] = useState<"escolher" | "lendo" | "conferir">("escolher");
  const [passo, setPasso] = useState("");
  const [erro, setErro] = useState("");
  const [salvo, setSalvo] = useState("");
  const [lido, setLido] = useState<Lido | null>(null);
  const [previa, setPrevia] = useState<{ url: string; pdf: boolean } | null>(null);
  const [aviso, setAviso] = useState<{ linha: string; msg: string | null } | null>(null);
  const [digitada, setDigitada] = useState("");
  const [chave, setChave] = useState(0);
  const fotoRef = useRef<HTMLInputElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa.url); }, [previa]);
  useEffect(() => {
    const linha = lido?.linha;
    if (!linha) return;
    let ativo = true;
    verificarBoletoLancado(linha).then((msg) => { if (ativo) setAviso({ linha, msg }); });
    return () => { ativo = false; };
  }, [lido?.linha]);
  const duplicado = aviso && aviso.linha === lido?.linha ? aviso.msg : null;

  function conferir(l: Lido) {
    setLido(l);
    setChave((k) => k + 1);
    setEstado("conferir");
  }

  function recomecar() {
    setEstado("escolher"); setLido(null); setErro(""); setPrevia(null); setDigitada("");
    if (fotoRef.current) fotoRef.current.value = "";
    if (arquivoRef.current) arquivoRef.current.value = "";
  }

  async function ler(arquivo: File) {
    setErro(""); setSalvo("");
    const pdf = arquivo.type === "application/pdf";
    if (!pdf && !arquivo.type.startsWith("image/")) { setErro("Use uma foto ou um PDF."); return; }
    setPrevia({ url: URL.createObjectURL(arquivo), pdf });
    setEstado("lendo");
    try {
      let canvas: HTMLCanvasElement | null = null;
      if (pdf) {
        setPasso("Procurando a linha digitável no PDF…");
        const texto = await textoDoPdf(arquivo).catch(() => "");
        const achado = acharBoletoNoTexto(texto, hoje);
        if (achado) return conferir({ descricao: beneficiarioNoTexto(texto), valor: achado.valor, vencimento: achado.vencimento, linha: achado.linha, fonte: "linha digitável do PDF (sem IA)" });
        setPasso("Procurando o código de barras…");
        canvas = await pdfParaCanvas(arquivo);
      } else {
        setPasso("Procurando o código de barras na foto…");
        canvas = await arquivoParaCanvas(arquivo);
      }
      const codigo = await lerCodigos(canvas, ["ITF"]);
      const achado = codigo ? lerBoleto(codigo, hoje) : null;
      if (achado) return conferir({ descricao: "", valor: achado.valor, vencimento: achado.vencimento, linha: achado.linha, fonte: "código de barras (sem IA)" });

      setPasso("Lendo com IA (pode levar alguns segundos)…");
      const envio = new FormData();
      // Foto e PDF escaneado vão como JPG comprimido; PDF com texto já foi tratado acima.
      envio.set("arquivo", pdf && arquivo.size <= 4 * 1024 * 1024 ? arquivo : await comprimirImagem(canvas));
      const r = await lerBoletoComIa(envio);
      if (!r.ok) {
        setErro(r.erro);
        return conferir({ descricao: "", valor: null, vencimento: null, linha: null, fonte: "preenchimento manual" });
      }
      conferir({ descricao: r.descricao, valor: r.valor, vencimento: r.vencimento, linha: r.linha, fonte: r.fonte });
    } catch {
      setErro("Não consegui ler este arquivo. Confira e preencha à mão.");
      conferir({ descricao: "", valor: null, vencimento: null, linha: null, fonte: "preenchimento manual" });
    }
  }

  function usarDigitada() {
    const r = lerBoleto(digitada, hoje);
    if (!r) { setErro("Linha digitável inválida: confira os números (47 ou 48 dígitos)."); return; }
    setErro("");
    conferir({ descricao: "", valor: r.valor, vencimento: r.vencimento, linha: r.linha, fonte: "linha digitável digitada" });
  }

  const escolha = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (f) void ler(f); };

  if (estado === "escolher" || estado === "lendo") {
    return (
      <div className="grid gap-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={estado === "lendo"} onClick={() => fotoRef.current?.click()}
            className="min-h-12 rounded-lg bg-marca-700 px-5 font-semibold text-white hover:bg-marca-800 disabled:opacity-50">📷 Tirar foto do boleto</button>
          <button type="button" disabled={estado === "lendo"} onClick={() => arquivoRef.current?.click()}
            className="min-h-12 rounded-lg border border-stone-300 bg-white px-5 font-semibold hover:bg-stone-50 disabled:opacity-50">Escolher foto ou PDF</button>
          <input ref={fotoRef} type="file" accept="image/*" capture="environment" hidden onChange={escolha} />
          <input ref={arquivoRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" hidden onChange={escolha} />
        </div>
        {estado === "lendo" && <p role="status" className="rounded-lg bg-stone-100 px-3 py-2 text-sm">{passo}</p>}
        <div className="grid gap-2 border-t border-stone-200 pt-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Campo rotulo="Ou digite/cole a linha digitável">
            <input value={digitada} onChange={(e) => setDigitada(e.target.value)} inputMode="numeric" placeholder="00000.00000 00000.000000 00000.000000 0 00000000000000" className={inputCls} />
          </Campo>
          <button type="button" onClick={usarDigitada} disabled={estado === "lendo" || digitada.replace(/\D/g, "").length < 44}
            className="min-h-10 rounded-lg border border-stone-300 bg-white px-4 text-sm font-semibold hover:bg-stone-50 disabled:opacity-50">Ler linha</button>
        </div>
        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        {salvo && <p role="status" className="rounded-lg bg-marca-50 px-3 py-2 text-sm text-emerald-700">{salvo}</p>}
      </div>
    );
  }

  const banco = lido?.linha && lido.linha.length === 47 ? BANCOS[lido.linha.slice(0, 3)] : null;
  return (
    <div className={cn("grid gap-4", previa && "lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]")}>
      {previa && (
        previa.pdf
          ? <iframe src={previa.url} title="Boleto importado" className="h-[32rem] w-full rounded-lg border border-stone-200" />
          // eslint-disable-next-line @next/next/no-img-element -- prévia local do arquivo escolhido
          : <img src={previa.url} alt="Boleto importado" className="max-h-[32rem] w-full rounded-lg border border-stone-200 object-contain" />
      )}
      <div className="grid content-start gap-3">
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
          <p className="font-semibold">Confira antes de salvar</p>
          <p>Lido por: {lido?.fonte}.{banco ? ` Banco: ${banco}.` : ""} Nada foi gravado ainda.</p>
          {lido?.linha && <p className="mt-1 break-all font-mono text-xs">{formatarLinha(lido.linha)}</p>}
        </div>
        {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>}
        {duplicado && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{duplicado}</p>}
        <FormBoleto key={chave} hoje={hoje} inicial={lido ?? undefined} aoSalvar={() => { recomecar(); setSalvo("Boleto salvo. Ele já aparece na lista e nos avisos de vencimento."); }} />
        <button type="button" onClick={recomecar} className="justify-self-start text-sm text-stone-600 underline">Cancelar e importar outro</button>
      </div>
    </div>
  );
}
