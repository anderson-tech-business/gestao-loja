import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Todas as telas dependem do usuário logado (cookies do Supabase), então são
  // renderizadas por requisição; Cache Components fica desligado (ver docs/architecture.md).
  cacheComponents: false,
  poweredByHeader: false,
  // Importação de boleto/nota: fotos já chegam comprimidas; PDFs até 4 MB (limite da Vercel é 4,5 MB).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Cabeçalhos de segurança em todas as rotas.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
      ],
    }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
