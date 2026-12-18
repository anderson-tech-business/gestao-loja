"use client";

// Leitura de arquivos no navegador, sem IA: texto de PDF (pdf.js), código de barras ITF
// dos boletos (zxing) e compressão de fotos antes de enviar ao servidor.

/** Carrega a imagem de um arquivo num canvas, com o lado maior limitado. */
export async function arquivoParaCanvas(arquivo: Blob, ladoMax = 2400): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(arquivo);
  const escala = Math.min(1, ladoMax / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * escala);
  c.height = Math.round(bmp.height * escala);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

/** Comprime para JPG com lado maior ~1600 px (economiza cota da IA e banda). */
export async function comprimirImagem(origem: Blob | HTMLCanvasElement, ladoMax = 1600): Promise<File> {
  const base = origem instanceof HTMLCanvasElement ? origem : await arquivoParaCanvas(origem, ladoMax);
  const escala = Math.min(1, ladoMax / Math.max(base.width, base.height));
  const c = document.createElement("canvas");
  c.width = Math.round(base.width * escala);
  c.height = Math.round(base.height * escala);
  c.getContext("2d")!.drawImage(base, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error("falha ao comprimir"))), "image/jpeg", 0.85));
  return new File([blob], "documento.jpg", { type: "image/jpeg" });
}

async function pdfjs() {
  const lib = await import("pdfjs-dist");
  lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  return lib;
}

/** Texto das primeiras páginas de um PDF (vazio se for só imagem escaneada). */
export async function textoDoPdf(arquivo: Blob, maxPaginas = 3): Promise<string> {
  const lib = await pdfjs();
  const tarefa = lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  const doc = await tarefa.promise;
  const partes: string[] = [];
  for (let n = 1; n <= Math.min(doc.numPages, maxPaginas); n++) {
    const pagina = await doc.getPage(n);
    const conteudo = await pagina.getTextContent();
    partes.push(conteudo.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join(""));
  }
  await tarefa.destroy();
  return partes.join("\n");
}

/** Desenha a 1ª página de um PDF num canvas (para ler código de barras ou mandar como imagem). */
export async function pdfParaCanvas(arquivo: Blob, escala = 2.5): Promise<HTMLCanvasElement> {
  const lib = await pdfjs();
  const tarefa = lib.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  const doc = await tarefa.promise;
  const pagina = await doc.getPage(1);
  const viewport = pagina.getViewport({ scale: escala });
  const c = document.createElement("canvas");
  c.width = Math.round(viewport.width);
  c.height = Math.round(viewport.height);
  await pagina.render({ canvas: c, canvasContext: c.getContext("2d")!, viewport }).promise;
  await tarefa.destroy();
  return c;
}

function girar(c: HTMLCanvasElement): HTMLCanvasElement {
  const r = document.createElement("canvas");
  r.width = c.height;
  r.height = c.width;
  const ctx = r.getContext("2d")!;
  ctx.translate(r.width / 2, r.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  return r;
}

/** Procura códigos de barras no canvas (ITF do boleto; QR/outros quando pedidos). Tenta também girado. */
export async function lerCodigos(c: HTMLCanvasElement, formatos: ("ITF" | "QR_CODE" | "CODE_128")[] = ["ITF"]): Promise<string | null> {
  const zx = await import("@zxing/library");
  const leitor = new zx.MultiFormatReader();
  const dicas = new Map<number, unknown>();
  dicas.set(zx.DecodeHintType.POSSIBLE_FORMATS, formatos.map((f) => zx.BarcodeFormat[f]));
  dicas.set(zx.DecodeHintType.TRY_HARDER, true);
  leitor.setHints(dicas as Map<import("@zxing/library").DecodeHintType, unknown>);
  for (const tela of [c, girar(c)]) {
    try {
      const fonte = new zx.HTMLCanvasElementLuminanceSource(tela);
      const r = leitor.decode(new zx.BinaryBitmap(new zx.HybridBinarizer(fonte)));
      return r.getText();
    } catch { /* não achou neste ângulo */ }
  }
  return null;
}
