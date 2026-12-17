import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

// Renova a sessão do Supabase e manda quem não está logado para /login.
export async function proxy(request: NextRequest) {
  let resposta = NextResponse.next({ request });
  const { url, chave } = supabaseEnv();
  const sb = createServerClient(url, chave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        lista.forEach(({ name, value }) => request.cookies.set(name, value));
        resposta = NextResponse.next({ request });
        lista.forEach(({ name, value, options }) => resposta.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await sb.auth.getUser();
  const emLogin = request.nextUrl.pathname.startsWith("/login");
  if (!data.user && !emLogin) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/login";
    destino.search = "";
    return NextResponse.redirect(destino);
  }
  // Verificação em duas etapas: sem AAL2 (código do autenticador), só a tela /mfa.
  if (data.user && !emLogin) {
    const emMfa = request.nextUrl.pathname.startsWith("/mfa");
    const { data: nivel } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    const verificado = nivel?.currentLevel === "aal2";
    if (!verificado && !emMfa) {
      const destino = request.nextUrl.clone();
      destino.pathname = "/mfa";
      destino.search = "";
      return NextResponse.redirect(destino);
    }
    if (verificado && emMfa) {
      const destino = request.nextUrl.clone();
      destino.pathname = "/";
      destino.search = "";
      return NextResponse.redirect(destino);
    }
  }
  if (data.user && emLogin) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/";
    destino.search = "";
    return NextResponse.redirect(destino);
  }
  return resposta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
