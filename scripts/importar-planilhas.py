"""Importa as planilhas da loja (planilhas/*.xlsx) para o banco Postgres/Supabase.

Uso:
    python scripts/importar-planilhas.py --dry-run          # só lê e gera o relatório
    python scripts/importar-planilhas.py                    # grava (DATABASE_URL do .env.local)
    python scripts/importar-planilhas.py --atualizar        # regrava registros já importados

Idempotente: cada registro guarda `origem = "planilha:ARQUIVO/ABA!CÉLULA"` (única);
rodar de novo não duplica. Sem --atualizar, registros já importados não são alterados
(preserva edições feitas no sistema).
"""
from __future__ import annotations

import argparse
import calendar
import datetime as dt
import difflib
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path

import openpyxl

RAIZ = Path(__file__).resolve().parent.parent
PASTA = RAIZ / "planilhas"
ANO = 2026
MESES = {
    "JANEIRO": 1, "FEVEREIRO": 2, "FEVERREIRO": 2, "MARCO": 3, "ABRIL": 4, "MAIO": 5, "JUNHO": 6,
    "JULHO": 7, "AGOSTO": 8, "SETEMBRO": 9, "OUTUBRO": 10, "NOVEMBRO": 11, "DEZEMBRO": 12,
}
TOL = 0.01


# ------------------------------------------------------------------ utilidades
def normalizar(txt: object) -> str:
    """Mesmo critério de public.normalizar_nome (SQL) e src/lib/normalizar.ts."""
    s = unicodedata.normalize("NFKD", str(txt or ""))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s.strip()).upper()


def limpar(txt: object) -> str:
    return re.sub(r"\s+", " ", str(txt or "").strip())


def numero(v: object) -> float | None:
    """Aceita número, '1.234,56', '(104,15)' (negativo), 'R$ 10'."""
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace("R$", "").replace(" ", "")
    if not s:
        return None
    neg = s.startswith("(") and s.endswith(")")
    s = s.strip("()")
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    try:
        n = float(s)
    except ValueError:
        return None
    return -n if neg else n


def data_celula(v: object, ano_padrao: int) -> dt.date | None:
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    if isinstance(v, (int, float)) and 30000 < v < 60000:  # serial do Excel
        return dt.date(1899, 12, 30) + dt.timedelta(days=int(v))
    if isinstance(v, str):
        m = re.fullmatch(r"\s*(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\s*", v)
        if m:
            d, mes, a = int(m[1]), int(m[2]), m[3]
            ano = ano_padrao if not a else (int(a) + 2000 if len(a) == 2 else int(a))
            try:
                return dt.date(ano, mes, d)
            except ValueError:
                return None
    return None


def mes_do_nome(nome: str) -> int | None:
    n = re.sub(r"[^A-Z]", "", normalizar(nome))
    for k, v in MESES.items():
        if n.startswith(k):
            return v
    return None


def r2(x: float) -> float:
    return round(x + 0.0, 2)


@dataclass
class Relatorio:
    contagem: Counter = field(default_factory=Counter)
    ignoradas: list[tuple[str, str, str]] = field(default_factory=list)  # (origem, motivo, conteúdo)
    avisos: dict[str, list[str]] = field(default_factory=lambda: defaultdict(list))

    def ignorar(self, origem: str, motivo: str, conteudo: object = "") -> None:
        self.ignoradas.append((origem, motivo, limpar(conteudo)[:80]))

    def aviso(self, secao: str, txt: str) -> None:
        self.avisos[secao].append(txt)


REL = Relatorio()


def origem(arquivo: str, aba: str, celula: str) -> str:
    return f"planilha:{arquivo}/{aba.strip()}!{celula}"


# ------------------------------------------------------------------ FIADOS
def ler_fiados() -> list[dict]:
    ws = openpyxl.load_workbook(PASTA / "FIADOS.xlsx", data_only=True)["FIADO 2026"]
    out = []
    for b in range(1, ws.max_column + 1, 3):
        mes = mes_do_nome(str(ws.cell(1, b + 1).value or ""))
        if not mes:
            continue
        ref = dt.date(ANO, mes, 1)
        for r in range(3, ws.max_row + 1):
            nome, val = ws.cell(r, b).value, ws.cell(r, b + 1).value
            org = origem("FIADOS", ws.title, ws.cell(r, b + 1).coordinate)
            if nome is None or not str(nome).strip():
                if val is not None:
                    REL.ignorar(org, "valor sem nome de cliente", val)
                continue
            if normalizar(nome).startswith("CLIENTE"):
                continue
            v = numero(val)
            if v is None or v <= 0:
                REL.ignorar(org, "fiado sem valor positivo", f"{nome} = {val}")
                continue
            prod = ws.cell(r, b + 2).value
            out.append({
                "nome": limpar(nome), "valor": r2(v), "mes": ref, "data": ref,
                "produtos": limpar(prod) if isinstance(prod, str) and prod.strip() else None, "origem": org,
            })
    # célula F1 e similares (fora dos blocos de dados)
    for c in ws[1]:
        if isinstance(c.value, (int, float)) and c.column % 3 == 0:
            REL.ignorar(origem("FIADOS", ws.title, c.coordinate), "número solto na linha de título", c.value)
    return out


def duplicados_provaveis(nomes: list[str]) -> list[tuple[str, str]]:
    uniq = sorted(set(nomes))
    pares = []
    for i, a in enumerate(uniq):
        for b in uniq[i + 1:]:
            ca, cb = a.replace(".", " ").split(), b.replace(".", " ").split()
            mesmo_inicio = ca and cb and ca[0] == cb[0] and len(ca[0]) >= 3
            sim = difflib.SequenceMatcher(None, a, b).ratio()
            if sim >= 0.82 or (mesmo_inicio and sim >= 0.75):
                pares.append((a, b))
    return pares


# ------------------------------------------------------------------ CAIXA
CAIXA_CAMPOS = [  # (campo, regex sobre o cabeçalho normalizado)
    ("pg_fiado", r"^(PG\.? ?FIADO|RECEBI FIADOS?|RECEB FIADOS?)$"),
    ("abertura", r"^ABRI CAIXA$"),
    ("dinheiro", r"^DINHEIRO$"),
    ("cartao", r"^CARTAO$"),
    ("pix", r"^PIX$"),
    ("fiado", r"^FIADO$"),
    ("saida", r"^(SAIDA|SAIDA DO CAIXA|SAIDA CX)$"),
    ("sistema", r"^SISTEMA$"),
    ("sangria", r"^SANGRIAS?$"),
    ("_total_dia", r"^TOTAL DIA$"),
    ("_total_entrada", r"^(TOTAL ENTRADA|TODAL QUE ENTROU)$"),
    ("_conferencia", r"^CONFERENCIA$"),
    ("_bilhete", r"^BILHETE$"),
]
ENTRADAS = ["abertura", "dinheiro", "cartao", "pix", "fiado", "saida", "sistema", "pg_fiado", "sangria"]


def mapear_cabecalho_caixa(ws, linha_cab: int) -> dict[str, int]:
    mapa: dict[str, int] = {}
    for c in range(2, min(ws.max_column, 30) + 1):
        txt = ws.cell(linha_cab, c).value
        if not isinstance(txt, str) and linha_cab > 1:
            txt = ws.cell(linha_cab - 1, c).value  # ex.: MES 12 tem 'RECEBI FIADO' na linha 1
        if not isinstance(txt, str):
            continue
        h = normalizar(txt)
        for campo, rx in CAIXA_CAMPOS:
            if campo not in mapa and re.match(rx, h):
                mapa[campo] = c
                break
    return mapa


def ler_caixa_aba(ws, arquivo: str, ano: int, mes: int, avisos_div: list[str]) -> list[dict]:
    linha_cab = next((r for r in range(1, 5) if normalizar(ws.cell(r, 1).value).startswith("DATA")
                      or normalizar(ws.cell(r, 2).value).startswith("ABRI")), None)
    if not linha_cab:
        REL.aviso("Caixa", f"{arquivo}/{ws.title}: cabeçalho não encontrado, aba ignorada")
        return []
    mapa = mapear_cabecalho_caixa(ws, linha_cab)
    faltam = [c for c in ENTRADAS if c not in mapa]
    REL.aviso("Caixa", f"{arquivo}/{ws.title.strip()}: colunas {sorted(mapa)}; ausentes: {faltam or 'nenhuma'}")
    datas_aba = set()
    linhas = []
    for r in range(linha_cab + 1, ws.max_row + 1):
        d = data_celula(ws.cell(r, 1).value, ano)
        if d:
            datas_aba.add(d)
            linhas.append((r, d))
    out = []
    for r, d in linhas:
        org = origem(arquivo, ws.title, f"A{r}")
        if d.month != mes or d.year != ano:
            # tenta corrigir mês/ano digitado errado (ex.: caixa 06 com 01/05)
            try:
                corr = d.replace(year=ano, month=mes)
            except ValueError:
                corr = None
            if corr and corr not in datas_aba:
                REL.aviso("Datas corrigidas", f"{org}: {d:%d/%m/%Y} → {corr:%d/%m/%Y} (mês da aba)")
                d = corr
            else:
                REL.ignorar(org, f"data {d:%d/%m/%Y} fora do mês da aba", d)
                continue
        vals, obs = {}, []
        for campo in ENTRADAS:
            col = mapa.get(campo)
            raw = ws.cell(r, col).value if col else None
            n = numero(raw)
            if raw is not None and n is None and str(raw).strip():
                obs.append(f"{campo}: {limpar(raw)}")
            vals[campo] = r2(n or 0.0)
        if "_bilhete" in mapa:
            b = ws.cell(r, mapa["_bilhete"]).value
            if b not in (None, ""):
                obs.append(f"Bilhete: {b if not isinstance(b, float) else f'{b:.2f}'.replace('.', ',')}")
        for c in range(max(mapa.values(), default=1) + 1, max(mapa.values(), default=1) + 3):
            if ws.cell(linha_cab, c).value is not None:
                break  # coluna com cabeçalho próprio (outra tabela ao lado)
            v = ws.cell(r, c).value
            if isinstance(v, str) and v.strip():
                obs.append(limpar(v))
        if all(v == 0 for v in vals.values()):
            REL.ignorar(org, "dia sem nenhum valor", f"{d:%d/%m/%Y}")
            continue
        # divergências com os totais da planilha
        tot_dia = vals["dinheiro"] + vals["cartao"] + vals["pix"]
        calc = {"_total_dia": tot_dia, "_total_entrada": tot_dia + vals["pg_fiado"], "_conferencia": tot_dia - vals["sistema"]}
        for k, v in calc.items():
            if k in mapa:
                pl = numero(ws.cell(r, mapa[k]).value)
                if pl is not None and abs(pl - v) > TOL:
                    nota = " (só o sinal invertido)" if abs(pl + v) <= TOL else ""
                    avisos_div.append(f"{d:%d/%m/%Y} ({arquivo}/{ws.title.strip()}) {k[1:]}: planilha {pl:.2f} × sistema {v:.2f}{nota}")
        out.append({"data": d, **vals, "observacao": "; ".join(obs) or None, "origem": org})
    return out


def ler_caixa() -> list[dict]:
    divs: list[str] = []
    out: list[dict] = []
    wb = openpyxl.load_workbook(PASTA / "CAIXA_2026.xlsx", data_only=True)
    for ws in wb.worksheets:
        mes = mes_do_nome(ws.title)
        if not mes:
            REL.aviso("Caixa", f"CAIXA_2026/{ws.title}: mês não identificado, aba ignorada")
            continue
        out += ler_caixa_aba(ws, "CAIXA_2026", ANO, mes, divs)
    # Abas de 2025 na SAIDAS_2026 são caixa (layout antigo)
    wb = openpyxl.load_workbook(PASTA / "SAIDAS_2026.xlsx", data_only=True)
    for ws in wb.worksheets:
        m = re.fullmatch(r"(MES|CAIXA) ?(\d{2})", normalizar(ws.title))
        if m:
            out += ler_caixa_aba(ws, "SAIDAS_2026", 2025, int(m[2]), divs)
    # data única
    vistos: dict[dt.date, str] = {}
    final = []
    for c in out:
        if c["data"] in vistos:
            REL.ignorar(c["origem"], f"data repetida (já importada de {vistos[c['data']]})", c["data"])
            continue
        vistos[c["data"]] = c["origem"]
        final.append(c)
    for d in divs:
        REL.aviso("Divergências de totais do caixa", d)
    return final


# ------------------------------------------------------------------ SAÍDAS
def ler_saidas(hoje: dt.date) -> tuple[list[dict], list[dict]]:
    wb = openpyxl.load_workbook(PASTA / "SAIDAS_2026.xlsx", data_only=True)
    boletos, fixos = [], []
    for ws in wb.worksheets:
        nome = ws.title.strip()
        if re.fullmatch(r"(MES|CAIXA) ?\d{2}", normalizar(nome)):
            continue  # caixa 2025, tratado em ler_caixa
        mes = mes_do_nome(nome)
        if not mes or not re.search(r"2026", nome):
            REL.aviso("Saídas", f"SAIDAS_2026/{nome}: layout livre/antigo, não importada")
            continue
        # boletos: A/B/C
        for r in range(3, ws.max_row + 1):
            desc, val, venc_raw = ws.cell(r, 1).value, ws.cell(r, 2).value, ws.cell(r, 3).value
            org = origem("SAIDAS_2026", nome, f"A{r}")
            if desc is None or not str(desc).strip():
                continue
            v = numero(val)
            if v is None:
                REL.ignorar(org, "boleto sem valor (separador)", desc)
                continue
            venc = data_celula(venc_raw, ANO)
            if not venc:
                REL.ignorar(org, f"vencimento inválido ({limpar(venc_raw) or 'vazio'})", f"{desc} {v:.2f}")
                continue
            if venc.year != ANO and venc.month == mes:
                REL.aviso("Datas corrigidas", f"{org}: {venc:%d/%m/%Y} → ano {ANO} (ano da aba)")
                venc = venc.replace(year=ANO)
            elif venc.year != ANO:
                REL.aviso("Datas suspeitas (mantidas)", f"{org}: {limpar(desc)} vence {venc:%d/%m/%Y} numa aba de {nome}")
            marca = ws.cell(r, 4).value
            obs = f"Marcado \"{limpar(marca)}\" na coluna D da planilha" if isinstance(marca, str) and marca.strip() else None
            boletos.append({"descricao": limpar(desc), "valor": r2(v), "vencimento": venc,
                            "pago": venc < hoje, "observacao": obs, "origem": org})
        # gastos fixos: localizar "GASTO FIXO"
        pos = next(((r, c) for r in (1, 2) for c in range(3, 12)
                    if normalizar(ws.cell(r, c).value).startswith("GASTO FIXO")), None)
        if not pos:
            REL.aviso("Saídas", f"SAIDAS_2026/{nome}: bloco GASTO FIXO não encontrado")
            continue
        _, c0 = pos
        for r in range(3, 21):
            desc, val, dia_raw = ws.cell(r, c0).value, ws.cell(r, c0 + 1).value, ws.cell(r, c0 + 2).value
            org = origem("SAIDAS_2026", nome, ws.cell(r, c0).coordinate)
            if desc is None or not str(desc).strip():
                if isinstance(ws.cell(r, c0 + 1).value, str):
                    REL.ignorar(org, "anotação no bloco de gastos fixos", ws.cell(r, c0 + 1).value)
                continue
            v = numero(val)
            if v is None:
                REL.ignorar(org, "gasto fixo sem valor", desc)
                continue
            d = data_celula(dia_raw, ANO)
            dia = d.day if d else (int(numero(dia_raw)) if numero(dia_raw) and 1 <= numero(dia_raw) <= 31 else None)
            if not dia:
                REL.ignorar(org, "gasto fixo sem dia de vencimento", f"{desc} {v}")
                continue
            ultimo = calendar.monthrange(ANO, mes)[1]
            venc = dt.date(ANO, mes, min(dia, ultimo))
            fixos.append({"descricao": limpar(desc), "valor": r2(v), "dia": dia, "mes": dt.date(ANO, mes, 1),
                          "vencimento": venc, "pago": venc < hoje, "origem": org})
    return boletos, fixos


# ------------------------------------------------------------------ PRODUTOS
def grupos_produto(ws) -> list[dict[str, int]]:
    cab = {c: normalizar(ws.cell(1, c).value) for c in range(2, ws.max_column + 1) if ws.cell(1, c).value}
    inicios = [c for c, h in cab.items() if h.startswith("COMP") or h.startswith("PRECO COMPRA")]
    grupos = []
    for i, ini in enumerate(inicios):
        fim = inicios[i + 1] if i + 1 < len(inicios) else ini + 5
        g = {"compra": ini}
        for c in range(ini + 1, fim):
            h = cab.get(c, "")
            if h.startswith("VENDA"):
                g["venda"] = c
            elif h.startswith(("QUANT", "UNID", "QUAT")):
                g["quant"] = c
            elif h.startswith("DATA"):
                g["data"] = c
        grupos.append(g)
    # dados além do último cabeçalho, mesma largura
    if grupos:
        ult = grupos[-1]
        largura = 5
        ultima_col = max((c.column for row in ws.iter_rows(min_row=2) for c in row if c.value is not None), default=0)
        k = 1
        while ult["compra"] + k * largura <= ultima_col:
            grupos.append({n: c + k * largura for n, c in ult.items()})
            k += 1
    return grupos


def ler_produtos() -> list[dict]:
    wb = openpyxl.load_workbook(PASTA / "PRODUTOS.xlsx", data_only=True)
    out = []
    for ws in wb.worksheets:
        cat = limpar(ws.title)
        grupos = grupos_produto(ws)
        if not grupos:
            REL.aviso("Produtos", f"PRODUTOS/{cat}: sem cabeçalho de compra, aba sem produtos")
            continue
        for r in range(2, ws.max_row + 1):
            nome = ws.cell(r, 1).value
            if nome is None or not str(nome).strip():
                continue
            compras, data_ant = [], None
            for g in grupos:
                pc = numero(ws.cell(r, g["compra"]).value)
                if pc is None:
                    continue
                org = origem("PRODUTOS", cat, ws.cell(r, g["compra"]).coordinate)
                pv = numero(ws.cell(r, g["venda"]).value) if "venda" in g else None
                qt = numero(ws.cell(r, g["quant"]).value) if "quant" in g else None
                d = data_celula(ws.cell(r, g["data"]).value, ANO) if "data" in g else None
                if pv is None:
                    REL.ignorar(org, "compra sem preço de venda", f"{nome} compra {pc}")
                    continue
                if d is None:
                    REL.ignorar(org, "compra sem data", f"{nome} compra {pc}")
                    continue
                raw_d = ws.cell(r, g["data"]).value
                if isinstance(raw_d, str) and data_ant and d < data_ant:
                    d = d.replace(year=d.year + 1)
                data_ant = d
                compras.append({"preco_compra": r2(pc), "preco_venda": r2(pv), "quantidade": max(qt or 0, 0),
                                "data": d, "origem": org})
                liq = pv - pc - pv * 0.08
                if liq < 0:
                    REL.aviso("Margens negativas (não corrigidas)",
                              f"{cat} › {limpar(nome)}: compra {pc:.2f}, venda {pv:.2f}, quant {qt or 0:g} "
                              f"({d:%d/%m/%Y}) → lucro líq. {liq:.2f}  [{org}]")
            if not compras:
                REL.ignorar(origem("PRODUTOS", cat, f"A{r}"), "linha sem compra (título de seção)", nome)
                continue
            out.append({"categoria": cat, "nome": limpar(nome), "compras": compras})
    return out


# ------------------------------------------------------------------ gravação
def conectar():
    try:
        import psycopg
    except ImportError:
        sys.exit("Instale as dependências: pip install -r scripts/requirements.txt")
    url = os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL_NON_POOLING")
    if not url:
        env = RAIZ / ".env.local"
        if env.exists():
            for linha in env.read_text(encoding="utf-8").splitlines():
                m = re.match(r"\s*(DATABASE_URL|POSTGRES_URL_NON_POOLING)\s*=\s*\"?([^\"]+)\"?\s*$", linha)
                if m:
                    url = m[2]
                    break
    if not url:
        sys.exit("Defina DATABASE_URL (string de conexão Postgres) no ambiente ou no .env.local")
    url = re.sub(r"[?&]supa=[^&]*", "", url)
    # prepare_threshold=None: compatível com o pooler do Supabase (modo transação)
    return psycopg.connect(url, prepare_threshold=None)


def gravar(conn, dados: dict, atualizar: bool) -> None:
    acao = "update set {}" if atualizar else "nothing"

    def upsert(sql_ins: str, cols: list[str], params: tuple, conflito: str = "origem") -> bool:
        sets = ", ".join(f"{c} = excluded.{c}" for c in cols)
        q = f"{sql_ins} on conflict ({conflito}) do {acao.format(sets) if atualizar else 'nothing'} returning (xmax = 0) as novo"
        row = cur.execute(q, params).fetchone()
        return bool(row and row[0])

    with conn.transaction(), conn.cursor() as cur:
        # clientes + fiados
        cid: dict[str, int] = {}
        for f in dados["fiados"]:
            if f["nome"] not in cid:
                cur.execute("insert into clientes (nome) values (%s) on conflict (nome_normalizado) do nothing", (f["nome"],))
                REL.contagem["clientes (novos)"] += cur.rowcount
                cid[f["nome"]] = cur.execute("select id from clientes where nome_normalizado = public.normalizar_nome(%s)",
                                             (f["nome"],)).fetchone()[0]
            if upsert("insert into fiados (cliente_id, data, mes_referencia, valor, produtos, origem) values (%s,%s,%s,%s,%s,%s)",
                      ["cliente_id", "data", "mes_referencia", "valor", "produtos"],
                      (cid[f["nome"]], f["data"], f["mes"], f["valor"], f["produtos"], f["origem"])):
                REL.contagem["fiados (novos)"] += 1
        # caixa
        for c in dados["caixa"]:
            cols = ENTRADAS + ["observacao", "origem"]
            if upsert(f"insert into caixa_dias (data, {', '.join(cols)}) values (%s{', %s' * len(cols)})",
                      cols, (c["data"], *[c[k] for k in cols]), conflito="data"):
                REL.contagem["caixa_dias (novos)"] += 1
        # boletos
        for b in dados["boletos"]:
            if upsert("insert into boletos (descricao, valor, vencimento, pago, observacao, origem) values (%s,%s,%s,%s,%s,%s)",
                      ["descricao", "valor", "vencimento", "pago", "observacao"],
                      (b["descricao"], b["valor"], b["vencimento"], b["pago"], b["observacao"], b["origem"])):
                REL.contagem["boletos (novos)"] += 1
        # gastos fixos: cadastro com valor/dia do mês mais recente
        recente: dict[str, dict] = {}
        for g in sorted(dados["fixos"], key=lambda x: x["mes"]):
            recente[normalizar(g["descricao"])] = g
        gid: dict[str, int] = {}
        for k, g in recente.items():
            cur.execute("insert into gastos_fixos (descricao, valor, dia_vencimento) values (%s,%s,%s) "
                        "on conflict (descricao_normalizada) do nothing", (g["descricao"], g["valor"], g["dia"]))
            REL.contagem["gastos_fixos (novos)"] += cur.rowcount
            gid[k] = cur.execute("select id from gastos_fixos where descricao_normalizada = public.normalizar_nome(%s)",
                                 (g["descricao"],)).fetchone()[0]
        for g in dados["fixos"]:
            if upsert("insert into gastos_fixos_mes (gasto_fixo_id, mes, valor, vencimento, pago, origem) values (%s,%s,%s,%s,%s,%s)",
                      ["valor", "vencimento", "pago"],
                      (gid[normalizar(g["descricao"])], g["mes"], g["valor"], g["vencimento"], g["pago"], g["origem"]),
                      conflito="gasto_fixo_id, mes"):
                REL.contagem["gastos_fixos_mes (novos)"] += 1
        # produtos
        catid: dict[str, int] = {}
        for p in dados["produtos"]:
            if p["categoria"] not in catid:
                cur.execute("insert into categorias (nome) values (%s) on conflict (nome) do nothing", (p["categoria"],))
                REL.contagem["categorias (novas)"] += cur.rowcount
                catid[p["categoria"]] = cur.execute("select id from categorias where nome = %s", (p["categoria"],)).fetchone()[0]
            cur.execute("insert into produtos (categoria_id, nome) values (%s,%s) on conflict (categoria_id, nome_normalizado) do nothing",
                        (catid[p["categoria"]], p["nome"]))
            REL.contagem["produtos (novos)"] += cur.rowcount
            pid = cur.execute("select id from produtos where categoria_id = %s and nome_normalizado = public.normalizar_nome(%s)",
                              (catid[p["categoria"]], p["nome"])).fetchone()[0]
            for c in p["compras"]:
                if upsert("insert into compras_produto (produto_id, data, preco_compra, preco_venda, quantidade, origem) values (%s,%s,%s,%s,%s,%s)",
                          ["data", "preco_compra", "preco_venda", "quantidade"],
                          (pid, c["data"], c["preco_compra"], c["preco_venda"], c["quantidade"], c["origem"])):
                    REL.contagem["compras_produto (novas)"] += 1
        for t in ["clientes", "fiados", "caixa_dias", "boletos", "gastos_fixos", "gastos_fixos_mes", "categorias", "produtos", "compras_produto"]:
            REL.contagem[f"{t} (total no banco)"] = cur.execute(f"select count(*) from {t}").fetchone()[0]


# ------------------------------------------------------------------ relatório
def escrever_relatorio(dados: dict, destino: Path, dry: bool) -> None:
    L = [f"# Relatório de importação — {dt.datetime.now():%d/%m/%Y %H:%M}", ""]
    L.append("Modo: **simulação (--dry-run), nada gravado**" if dry else "Modo: **gravação no banco**")
    L += ["", "## Registros lidos das planilhas", "", "| Tabela | Registros |", "|---|---:|"]
    L.append(f"| fiados | {len(dados['fiados'])} |")
    L.append(f"| clientes (nomes distintos) | {len({normalizar(f['nome']) for f in dados['fiados']})} |")
    L.append(f"| caixa_dias | {len(dados['caixa'])} |")
    L.append(f"| boletos | {len(dados['boletos'])} (pagos por vencimento passado: {sum(b['pago'] for b in dados['boletos'])}) |")
    L.append(f"| gastos_fixos (distintos) | {len({normalizar(g['descricao']) for g in dados['fixos']})} |")
    L.append(f"| gastos_fixos_mes | {len(dados['fixos'])} |")
    L.append(f"| categorias | {len({p['categoria'] for p in dados['produtos']})} |")
    L.append(f"| produtos | {len(dados['produtos_unicos'])} (de {len(dados['produtos'])} linhas) |")
    L.append(f"| compras_produto | {sum(len(p['compras']) for p in dados['produtos_unicos'])} |")
    if REL.contagem:
        L += ["", "## Gravação no banco", "", "| Item | Qtde |", "|---|---:|"]
        L += [f"| {k} | {v} |" for k, v in sorted(REL.contagem.items())]
    # duplicados
    L += ["", "## Possíveis clientes duplicados (não fundidos automaticamente)", ""]
    pares = duplicados_provaveis([normalizar(f["nome"]) for f in dados["fiados"]])
    L += [f"- {a}  ↔  {b}" for a, b in pares] or ["- nenhum"]
    L += ["", "## Possíveis gastos fixos duplicados", ""]
    pares = duplicados_provaveis([normalizar(g["descricao"]) for g in dados["fixos"]])
    L += [f"- {a}  ↔  {b}" for a, b in pares] or ["- nenhum"]
    prods = defaultdict(int)
    for p in dados["produtos"]:
        prods[(p["categoria"], normalizar(p["nome"]))] += 1
    rep = [f"- {c} › {n} ({q} linhas; compras unidas no mesmo produto)" for (c, n), q in prods.items() if q > 1]
    L += ["", "## Produtos repetidos na mesma categoria", ""] + (rep or ["- nenhum"])
    for secao, itens in REL.avisos.items():
        L += ["", f"## {secao} ({len(itens)})", ""] + [f"- {i}" for i in itens]
    motivos = Counter(m for _, m, _ in REL.ignoradas)
    L += ["", f"## Linhas ignoradas ({len(REL.ignoradas)})", "", "| Motivo | Qtde |", "|---|---:|"]
    L += [f"| {m} | {q} |" for m, q in motivos.most_common()]
    L += ["", "| Origem | Motivo | Conteúdo |", "|---|---|---|"]
    L += [f"| {o} | {m} | {c.replace('|', '/')} |" for o, m, c in REL.ignoradas]
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text("\n".join(L) + "\n", encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="não grava; só gera o relatório")
    ap.add_argument("--atualizar", action="store_true", help="regrava registros já importados com os valores da planilha")
    ap.add_argument("--relatorio", default=str(RAIZ / "scripts" / "saida" / "relatorio-importacao.md"))
    ap.add_argument("--hoje", help="data de referência dd/mm/aaaa para marcar boletos pagos (padrão: hoje em São Paulo)")
    a = ap.parse_args()
    try:
        from zoneinfo import ZoneInfo
        hoje = dt.datetime.now(ZoneInfo("America/Sao_Paulo")).date()
    except Exception:
        hoje = dt.date.today()
    if a.hoje:
        hoje = dt.datetime.strptime(a.hoje, "%d/%m/%Y").date()

    boletos, fixos = ler_saidas(hoje)
    dados = {"fiados": ler_fiados(), "caixa": ler_caixa(), "boletos": boletos, "fixos": fixos, "produtos": ler_produtos()}
    # produtos repetidos na mesma categoria → unir compras
    unidos: dict[tuple[str, str], dict] = {}
    for p in dados["produtos"]:
        k = (p["categoria"], normalizar(p["nome"]))
        if k in unidos:
            unidos[k]["compras"] = unidos[k]["compras"] + p["compras"]
        else:
            unidos[k] = {**p}
    dados["produtos_unicos"] = list(unidos.values())

    if not a.dry_run:
        with conectar() as conn:
            gravar(conn, {**dados, "produtos": dados["produtos_unicos"]}, a.atualizar)
    escrever_relatorio(dados, Path(a.relatorio), a.dry_run)
    print(f"Relatório: {a.relatorio}")
    for k, v in sorted(REL.contagem.items()):
        print(f"  {k}: {v}")
    print(f"  linhas ignoradas: {len(REL.ignoradas)}")


if __name__ == "__main__":
    main()
