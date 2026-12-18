import { z } from "zod";
import { lerValor } from "./formato";

/** Estado devolvido pelas Server Actions aos formulários. */
export type Estado = { ok?: string; erro?: string; t?: number } | null;

export const sucesso = (ok: string): Estado => ({ ok, t: Date.now() });
export const falha = (erro: string): Estado => ({ erro, t: Date.now() });

/** Valor em reais escrito como "1.234,56" ou "1234.56". */
export const zValor = (opts: { min?: number; permitirNegativo?: boolean } = {}) =>
  z.preprocess(
    (v) => (typeof v === "string" ? lerValor(v) : v),
    z.number({ error: "Informe um valor válido" }).refine(
      (n) => (opts.permitirNegativo ? true : n >= (opts.min ?? 0)),
      { message: opts.min && opts.min > 0 ? "O valor deve ser maior que zero" : "O valor não pode ser negativo" },
    ),
  );

/** Quantidade escrita como "10,5", "10.5" ou "1.500". */
const lerQuantidade = z.number({ error: "Quantidade inválida" }).min(0, "Quantidade não pode ser negativa");
export const zQuantidade = z.preprocess((v) => (typeof v === "string" ? lerValor(v) : v), lerQuantidade);
/** Quantidade opcional: vazio vira null; texto inválido é recusado. */
export const zQuantidadeOpcional = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? null : (lerValor(v) ?? Number.NaN)) : v), lerQuantidade.nullable());

/** Campo de valor opcional: vazio vira 0. */
export const zValorOuZero = z.preprocess(
  (v) => (typeof v === "string" ? (v.trim() === "" ? 0 : lerValor(v)) : (v ?? 0)),
  z.number({ error: "Valor inválido" }),
);

export const zData = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").refine((s) => !Number.isNaN(Date.parse(s)), "Data inválida");
export const zId = z.coerce.number().int().positive();
export const zTexto = (nome: string, max = 200) => z.string().trim().min(1, `Informe ${nome}`).max(max);

/** Alterar/excluir não dá erro no banco quando nenhuma linha é atingida; nesse caso nada foi gravado. */
export const NADA_GRAVADO = "Nada foi gravado: este registro não existe mais ou você não pode alterá-lo. Atualize a página.";

/** Converte FormData em objeto e valida. */
export function validar<T extends z.ZodType>(schema: T, fd: FormData): { dados: z.infer<T> } | { erro: string } {
  const obj: Record<string, unknown> = {};
  fd.forEach((v, k) => {
    if (!k.startsWith("$")) obj[k] = typeof v === "string" ? v : undefined;
  });
  const r = schema.safeParse(obj);
  if (!r.success) return { erro: r.error.issues.map((i) => i.message).join("; ") };
  return { dados: r.data };
}

/** Traduz erros comuns do Postgres. */
export function erroBanco(e: { code?: string; message?: string } | null): string {
  if (!e) return "Erro desconhecido";
  if (e.code === "23505") return "Já existe um registro com esses dados.";
  if (e.code === "23503") return "Registro em uso por outros lançamentos.";
  if (e.code === "23514") return "Algum valor está fora do permitido.";
  if (e.code === "P0001" && e.message) return e.message; // mensagem escrita nas nossas funções do banco
  if (e.code === "42501") return "Você não tem permissão para isso.";
  return `Erro ao salvar: ${e.message ?? e.code}`;
}
