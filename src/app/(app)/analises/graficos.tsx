"use client";

import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

import { COR } from "./cores";

export type Serie = { chave: string; nome: string; cor: string; tracejado?: boolean };
type Linha = Record<string, string | number | null>;

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const compacto = (v: number) =>
  Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mil` : `R$ ${v.toFixed(0)}`;

export type Formato = "brl" | "pct" | "num";
const fmtValor = (f: Formato) => (v: number) =>
  f === "pct" ? `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`
  : f === "num" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : brl(v);
const fmtEixo = (f: Formato) => (v: number) =>
  f === "pct" ? `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%`
  : f === "num" ? v.toLocaleString("pt-BR", { notation: "compact" }) : compacto(v);

const eixo = { fontSize: 13, fill: "#57534e" };
const grade = <CartesianGrid stroke="#e7e5e4" vertical={false} />;
const dica = (f: Formato = "brl") => (
  <Tooltip
    formatter={(v) => fmtValor(f)(Number(v))}
    cursor={{ fill: "rgba(120,113,108,0.08)", stroke: "#a8a29e" }}
    contentStyle={{ borderRadius: 8, borderColor: "#d6d3d1", fontSize: 13 }}
    labelStyle={{ fontWeight: 600, color: "#1c1917" }}
  />
);
const legenda = <Legend iconType="circle" iconSize={10} wrapperStyle={{ fontSize: 13, color: "#44403c" }} />;

export function Barras({ dados, series, empilhado, altura = 400, rotuloX = "rotulo", formato = "brl" }:
  { dados: Linha[]; series: Serie[]; empilhado?: boolean; altura?: number; rotuloX?: string; formato?: Formato }) {
  return (
    <div style={{ height: altura }} className="w-full">
      <ResponsiveContainer>
        <BarChart data={dados} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={2} barCategoryGap="20%">
          {grade}
          <XAxis dataKey={rotuloX} tick={eixo} tickLine={false} axisLine={{ stroke: "#d6d3d1" }} />
          <YAxis tickFormatter={fmtEixo(formato)} tick={eixo} tickLine={false} axisLine={false} width={72} />
          <ReferenceLine y={0} stroke="#78716c" />
          {dica(formato)}
          {series.length > 1 && legenda}
          {series.map((s, i) => (
            <Bar isAnimationActive={false} key={s.chave} dataKey={s.chave} name={s.nome} fill={s.cor} stackId={empilhado ? "a" : undefined}
              stroke="#fff" strokeWidth={empilhado ? 2 : 0}
              radius={!empilhado || i === series.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={48} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BarrasHorizontais({ dados, cor = COR.s1, altura, formato = "brl", nomeSerie = "Gasto" }:
  { dados: { nome: string; valor: number }[]; cor?: string; altura?: number; formato?: Formato; nomeSerie?: string }) {
  return (
    <div style={{ height: altura ?? Math.max(200, dados.length * 36) }} className="w-full">
      <ResponsiveContainer>
        <BarChart data={dados} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid stroke="#e7e5e4" horizontal={false} />
          <XAxis type="number" tickFormatter={fmtEixo(formato)} tick={eixo} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="nome" tick={{ ...eixo, fontSize: 12 }} tickLine={false} axisLine={false} width={190} />
          {dica(formato)}
          <Bar isAnimationActive={false} dataKey="valor" name={nomeSerie} fill={cor} radius={[0, 4, 4, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Linhas({ dados, series, altura = 400, rotuloX = "rotulo", formato = "brl" }:
  { dados: Linha[]; series: Serie[]; altura?: number; rotuloX?: string; formato?: Formato }) {
  return (
    <div style={{ height: altura }} className="w-full">
      <ResponsiveContainer>
        <LineChart data={dados} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
          {grade}
          <XAxis dataKey={rotuloX} tick={eixo} tickLine={false} axisLine={{ stroke: "#d6d3d1" }} />
          <YAxis tickFormatter={fmtEixo(formato)} tick={eixo} tickLine={false} axisLine={false} width={72} />
          {dica(formato)}
          {series.length > 1 && legenda}
          {series.map((s) => (
            <Line isAnimationActive={false} key={s.chave} dataKey={s.chave} name={s.nome} stroke={s.cor} strokeWidth={2}
              strokeDasharray={s.tracejado ? "6 4" : undefined} connectNulls
              dot={{ r: 4, strokeWidth: 2, stroke: "#fff", fill: s.cor }} activeDot={{ r: 6, stroke: "#fff", strokeWidth: 2 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
