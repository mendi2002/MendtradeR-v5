import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  corsHeadersFor,
  DERIV_APP_ID,
  isAllowedOrigin,
  parseAllowedOrigins,
} from "../../_shared/deriv-security.ts";

const allowedOrigins = parseAllowedOrigins(
  Deno.env.get("MENDTRADER_ALLOWED_ORIGINS"),
);

const reply = (
  body: Record<string, unknown>,
  status = 200,
  origin = "",
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeadersFor(origin, allowedOrigins),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") ?? "";

  if (req.method === "OPTIONS") {
    if (!isAllowedOrigin(origin, allowedOrigins)) {
      return reply({ error: "Origem não autorizada." }, 403);
    }
    return new Response("ok", {
      status: 200,
      headers: corsHeadersFor(origin, allowedOrigins),
    });
  }

  if (origin && !isAllowedOrigin(origin, allowedOrigins)) {
    return reply({ error: "Origem não autorizada." }, 403);
  }
  if (req.method !== "POST") {
    return reply({ error: "Método não permitido." }, 405, origin);
  }

  try {
    const body = await req.json();
    const token = typeof body.token === "string" ? body.token.trim() : "";
    const requestedAccountId =
      typeof body.account_id === "string" ? body.account_id.trim() : "";
    const suppliedAppId =
      typeof body.app_id === "string" ? body.app_id.trim() : "";

    if (token.length < 20 || token.length > 4096) {
      return reply({ error: "Token inválido ou em falta." }, 400, origin);
    }
    if (
      requestedAccountId &&
      !/^[A-Z0-9]{6,32}$/i.test(requestedAccountId)
    ) {
      return reply({ error: "ID de conta inválido." }, 400, origin);
    }
    if (suppliedAppId && suppliedAppId !== DERIV_APP_ID) {
      return reply({ error: "App ID não autorizado." }, 400, origin);
    }

    const headers = {
      Authorization: `Bearer ${token}`,
      "Deriv-App-ID": DERIV_APP_ID,
      Accept: "application/json",
    };

    const listResponse = await fetch(
      "https://api.derivws.com/trading/v1/options/accounts",
      { headers },
    );
    const list = await listResponse.json().catch(() => ({}));
    if (!listResponse.ok) {
      const message = list?.errors?.[0]?.message ||
        "A Deriv não autorizou a consulta das contas. Confirma as permissões Trade do token.";
      return reply(
        { error: message, status: listResponse.status },
        listResponse.status >= 400 && listResponse.status < 500
          ? listResponse.status
          : 502,
        origin,
      );
    }

    const entries = Array.isArray(list?.data)
      ? list.data
      : (list?.data ? [list.data] : []);
    const demoAccounts = entries.filter(
      (item: Record<string, unknown>) =>
        String(item?.account_type ?? "").toLowerCase() === "demo",
    );
    const account = requestedAccountId
      ? demoAccounts.find(
        (item: Record<string, unknown>) =>
          String(item?.account_id ?? "").toUpperCase() ===
            requestedAccountId.toUpperCase(),
      )
      : demoAccounts[0];

    if (!account) {
      return reply(
        {
          error: requestedAccountId
            ? "O ID indicado não corresponde a uma conta DEMO disponível para este token."
            : "Não foi encontrada uma conta DEMO para este token. Confirma que o token pertence à tua conta e tem permissão Trade.",
        },
        400,
        origin,
      );
    }

    const accountId = String(account.account_id ?? "");
    if (!accountId) {
      return reply(
        { error: "A Deriv devolveu uma conta sem identificador válido." },
        502,
        origin,
      );
    }

    const otpResponse = await fetch(
      `https://api.derivws.com/trading/v1/options/accounts/${encodeURIComponent(accountId)}/otp`,
      { method: "POST", headers },
    );
    const otp = await otpResponse.json().catch(() => ({}));
    if (!otpResponse.ok) {
      const message = otp?.errors?.[0]?.message ||
        "A Deriv recusou a criação da sessão DEMO.";
      return reply(
        { error: message, status: otpResponse.status },
        otpResponse.status >= 400 && otpResponse.status < 500
          ? otpResponse.status
          : 502,
        origin,
      );
    }

    const url = otp?.data?.url;
    if (
      typeof url !== "string" ||
      !url.startsWith(
        "wss://api.derivws.com/trading/v1/options/ws/demo?otp=",
      )
    ) {
      return reply(
        { error: "A Deriv não devolveu uma sessão DEMO válida." },
        502,
        origin,
      );
    }
    return reply({ url, account_id: accountId, account_type: "demo" }, 200, origin);
  } catch {
    return reply(
      { error: "Não foi possível iniciar a sessão DEMO. Confirma os dados e tenta novamente." },
      400,
      origin,
    );
  }
});
