/** Mesmo critério de public.normalizar_nome (SQL): sem acento, maiúsculas, espaços simples. */
export function normalizar(txt: string | null | undefined): string {
  return String(txt ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

/** Escapa curingas do LIKE para buscas parciais seguras. */
export function padraoBusca(txt: string): string {
  return `%${normalizar(txt).replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
}
