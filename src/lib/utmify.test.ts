import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sendUtmifyRequest, utmifyTestOnly, type UtmifyOrder } from "./utmify.server";

const order: UtmifyOrder = {
  orderId: "existing-order-30", status: "waiting_payment", createdAt: 1796877700098,
  customer: { name: "Teste", email: "teste@example.com", phone: "", document: "" },
  products: [{ id: "30", name: "AiDEX G7", priceInCents: 18200 }], amountCents: 18200,
};

describe("UTMfy orders", () => {
  it("allows saving a pending test without marking a paid sale", () => {
    assert.equal(utmifyTestOnly("waiting_payment", true), false);
  });
  it("rejects registering a fake paid sale", () => {
    assert.throws(() => utmifyTestOnly("paid", true), /Só é permitido registrar teste pendente/);
  });
  it("sends an unpaid order in BRL without an approval date or test-only flag", async () => {
    let payload: Record<string, unknown> = {};
    const request: typeof fetch = async (url, init) => {
      assert.equal(url, "https://api.utmify.com.br/api-credentials/orders");
      payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(null, { status: 200 });
    };
    assert.equal((await sendUtmifyRequest("test-only-not-a-credential", order, request)).ok, true);
    assert.equal(payload['status'], "waiting_payment");
    assert.equal(payload['approvedDate'], null);
    assert.equal(payload['isTest'], false);
    assert.equal(Object.hasOwn(payload['customer'] as object, 'ip'), false);
    assert.equal((payload['customer'] as Record<string, unknown>)['phone'], null);
    assert.equal((payload['customer'] as Record<string, unknown>)['document'], null);
    assert.equal((payload['commission'] as Record<string, unknown>)['currency'], "BRL");
    assert.equal((payload['commission'] as Record<string, unknown>)['totalPriceInCents'], 18200);
  });
  it("retries transient errors with exactly the same ID, dates and total", async () => {
    const bodies: string[] = [];
    const request: typeof fetch = async (_url, init) => {
      bodies.push(String(init?.body));
      return new Response(null, { status: bodies.length < 3 ? 503 : 200 });
    };
    const r = await sendUtmifyRequest("test-only-not-a-credential", order, request);
    assert.equal(r.ok, true);
    assert.equal(bodies.length, 3);
    assert.equal(new Set(bodies).size, 1);
  });
  it("does not retry authentication errors or disclose the provider response", async () => {
    let calls = 0;
    const request: typeof fetch = async () => {
      calls++;
      return new Response("private response must never escape", { status: 401 });
    };
    const r = await sendUtmifyRequest("test-only-not-a-credential", order, request);
    assert.equal(calls, 1);
    assert.equal(r.status, 401);
    assert.equal(r.error, "Credencial recusada pela UTMfy");
  });
  it("updates the main paid order with a separate paid upsell without doubling revenue", async () => {
    const request: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { orderId: string; status: string; products: { priceInCents: number }[]; commission: { totalPriceInCents: number } };
      assert.equal(body.orderId, "existing-order-30");
      assert.equal(body.status, "paid");
      assert.equal(body.products.length, 2);
      assert.equal(body.products.reduce((s, p) => s + p.priceInCents, 0), 27200);
      assert.equal(body.commission.totalPriceInCents, 27200);
      return new Response(null, { status: 200 });
    };
    await sendUtmifyRequest("test-only-not-a-credential", { ...order, status: "paid", approvedAt: 1796877800098,
      products: [...order.products, { id: "upsell-existing", name: "Kit extra", priceInCents: 9000 }], amountCents: 27200 }, request);
  });
});