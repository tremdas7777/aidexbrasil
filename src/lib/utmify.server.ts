// Envio de vendas para a UTMify (API de credenciais). Somente servidor.
// O token do painel fica em private_settings; o segredo de ambiente é fallback. Nunca retornar o token.
export type UtmParams = Partial<
  Record<"src" | "sck" | "utm_source" | "utm_medium" | "utm_campaign" | "utm_content" | "utm_term", string | null>
>;

export type UtmifyOrder = {
  orderId: string;
  status: "waiting_payment" | "paid" | "refused";
  createdAt: number; // epoch ms
  approvedAt?: number | null;
  customer: { name: string; email: string; phone: string; document: string; ip?: string | null };
  /** Itens do pedido; a soma é o total da venda (pedido principal + upsells pagos). */
  products: { id: string; name: string; priceInCents: number }[];
  amountCents: number;
  utm?: UtmParams;
  isTest?: boolean;
  paymentMethod?: "pix" | "credit_card";
};

const TOKEN_KEY = "utmify_api_token";

export async function getUtmifyToken(): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("private_settings").select("value").eq("key", TOKEN_KEY).maybeSingle();
  // Uma linha vazia é exclusão explícita pelo painel: não reativar segredo antigo.
  return data ? data.value?.trim() || null : process.env["UTMIFY_API_TOKEN"]?.trim() || null;
}

export async function saveUtmifyToken(token: string): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin
    .from("private_settings")
    .upsert({ key: TOKEN_KEY, value: token, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function deleteUtmifyToken(): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("private_settings").upsert({ key: TOKEN_KEY, value: "", updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function isUtmifyConfigured(): Promise<boolean> {
  return Boolean(await getUtmifyToken());
}

/** Formato "YYYY-MM-DD HH:MM:SS" em UTC, exigido pela UTMify. */
function fmt(ms: number): string {
  return new Date(ms).toISOString().replace("T", " ").slice(0, 19);
}

/** Nunca lança erro: falha na UTMify não pode quebrar o checkout. */
export async function sendUtmifyOrder(o: UtmifyOrder): Promise<{ ok: boolean; status?: number; error?: string }> {
  try {
  const token = await getUtmifyToken();
  if (!token) return { ok: false, error: "Token não configurado" };
  return sendUtmifyRequest(token, o);
  } catch {
    return { ok: false, error: "Não foi possível consultar a configuração da UTMfy" };
  }
}

/** API documentada: mesmo orderId e createdAt em todas as tentativas e atualizações. */
export async function sendUtmifyRequest(token: string, o: UtmifyOrder, request: typeof fetch = fetch) {
  const u = o.utm ?? {};
  const body = JSON.stringify({
        orderId: o.orderId,
        platform: "AidexCheckout",
        paymentMethod: o.paymentMethod ?? "pix",
        status: o.status,
        createdAt: fmt(o.createdAt),
        approvedDate: o.status === "paid" ? fmt(o.approvedAt ?? Date.now()) : null,
        refundedAt: null,
        customer: { name: o.customer.name, email: o.customer.email,
          phone: o.customer.phone || null, document: o.customer.document || null,
          country: "BR", ...(o.customer.ip ? { ip: o.customer.ip } : {}) },
        products: o.products.map((p) => ({ ...p, planId: null, planName: null, quantity: 1 })),
        trackingParameters: {
          src: u.src ?? null, sck: u.sck ?? null,
          utm_source: u.utm_source ?? null, utm_campaign: u.utm_campaign ?? null,
          utm_medium: u.utm_medium ?? null, utm_content: u.utm_content ?? null,
          utm_term: u.utm_term ?? null,
        },
        commission: { totalPriceInCents: o.amountCents, gatewayFeeInCents: 0,
          userCommissionInCents: o.amountCents, currency: "BRL" },
        isTest: o.isTest ?? false,
  });
  let result: { ok: boolean; status?: number; error?: string; attempts: number } =
    { ok: false, error: "Falha de conexão", attempts: 0 };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
    const res = await request("https://api.utmify.com.br/api-credentials/orders", {
      method: "POST",
      headers: { "x-api-token": token, "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) return { ok: true, status: res.status, attempts: attempt };
    // Classificar campos conhecidos, sem retornar texto livre do provedor.
    const providerBody = await res.text().catch(() => "");
    const reason = redactUtmifyError(providerBody);
    result = { ok: false, status: res.status, attempts: attempt,
      error: res.status === 401 || res.status === 403 ? "Credencial recusada pela UTMfy"
        : res.status === 429 ? "Limite temporário da UTMfy"
        : res.status >= 500 ? "UTMfy temporariamente indisponível"
        : reason };
    if (res.status !== 429 && res.status < 500) break;
    } catch {
      result = { ok: false, error: "Falha de conexão com a UTMfy", attempts: attempt };
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** (attempt - 1)));
  }
  console.error("UTMify delivery failed", { status: result.status ?? null, message: result.error, attempts: result.attempts });
  return result;
}

export function redactUtmifyError(body: string): string {
  if (/api.?token|credential|credencial|token.*(invalid|inválid|not found|não encontr)|INVALID_TOKEN/i.test(body))
    return "Credencial recusada pela UTMfy; use Credenciais de API do perfil correto";
  if (/createdAt|approvedDate|refundedAt/i.test(body)) return "UTMfy recusou as datas do pedido";
  if (/commission|priceInCents|currency/i.test(body)) return "UTMfy recusou os valores ou moeda do pedido";
  if (/customer|document|email|phone/i.test(body)) return "UTMfy recusou os dados do comprador";
  if (/products|planId|planName/i.test(body)) return "UTMfy recusou os itens do pedido";
  return "Pedido recusado pela UTMfy; confira os campos e a credencial";
}

/** Testes persistidos nunca podem simular uma venda paga. */
export function utmifyTestOnly(status: "paid" | "waiting_payment", registerPending: boolean): boolean {
  if (registerPending && status !== "waiting_payment") throw new Error("Só é permitido registrar teste pendente.");
  return !registerPending;
}
