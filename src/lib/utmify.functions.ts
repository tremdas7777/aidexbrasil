import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  deleteUtmifyToken,
  getUtmifyToken,
  saveUtmifyToken,
  sendUtmifyOrder,
  utmifyTestOnly,
} from "./utmify.server";
import { getBundle } from "./bundles";

const pw = z.object({ password: z.string().min(1).max(200) });

function assertAdmin(password: string) {
  if (password !== process.env["ADMIN_PASSWORD"]) throw new Error("Não autorizado");
}

export const getUtmifyStatus = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => pw.parse(d))
  .handler(async ({ data }) => {
    assertAdmin(data.password);
    const token = await getUtmifyToken();
    return { configured: Boolean(token) };
  });

export const saveUtmifyTokenFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => pw.extend({ token: z.string().min(10).max(200) }).parse(d))
  .handler(async ({ data }) => {
    assertAdmin(data.password);
    await saveUtmifyToken(data.token.trim());
    return { ok: true };
  });

export const deleteUtmifyTokenFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => pw.parse(d))
  .handler(async ({ data }) => {
    assertAdmin(data.password);
    await deleteUtmifyToken();
    return { ok: true };
  });

export const sendUtmifyTest = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    pw.extend({ status: z.enum(["paid", "waiting_payment"]).default("paid"), registerPending: z.boolean().default(false) }).parse(d),
  )
  .handler(async ({ data }) => {
    assertAdmin(data.password);
    const pending = data.status === "waiting_payment";
    const isTest = utmifyTestOnly(data.status, data.registerPending);
    const orderId = `aidex-teste-${pending ? "pendente" : "pago"}-${Date.now()}`;
    const bundle = getBundle("30");
    const result = await sendUtmifyOrder({
      isTest,
      orderId,
      status: data.status,
      createdAt: Date.now(),
      approvedAt: pending ? null : Date.now(),
      customer: {
        name: "Maria Teste Silva",
        email: "maria.teste@exemplo.com",
        phone: "11999999999",
        document: "52998224725",
      },
      products: [{ id: bundle.id, name: `TESTE AiDEX — ${bundle.name}`, priceInCents: Math.round(bundle.price * 100) }],
      amountCents: Math.round(bundle.price * 100),
      utm: { utm_source: "teste" },
    });
    return { ...result, orderId };
  });

/** Reenvia apenas um pedido pendente existente: não cria nem aprova cobrança. */
export const resendUtmifyPending = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => pw.extend({ orderId: z.string().min(1).max(150) }).parse(d))
  .handler(async ({ data }) => {
    assertAdmin(data.password);
    const { getOrder, reportPendingToUtmify } = await import("./pix-orders.server");
    const o = await getOrder(data.orderId);
    if (!o || !["pending", "waiting_payment", "processing"].includes(o.status) || o.customer.upsellOf || o.customer.testOf)
      throw new Error("Selecione um pedido principal pendente existente.");
    await reportPendingToUtmify({ id: o.id, amountCents: o.amount_cents, customer: o.customer,
      bundleId: o.bundle_id, bundleName: o.bundle_name, utm: o.utm ?? {}, createdAt: Date.now() });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin.from("pix_orders").select("report_result").eq("id", o.id).maybeSingle();
    const report = row?.report_result as { utmifyPending?: { ok?: boolean; status?: number; error?: string } } | null;
    const r = report?.utmifyPending;
    return { ok: r?.ok === true, status: r?.status ?? null, error: r?.error ?? null };
  });
