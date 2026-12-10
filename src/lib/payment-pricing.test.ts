import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkoutTotals, PIX_DISCOUNT, PUBLIC_PIX_DISCOUNT_ENABLED } from "./payment-pricing";

describe("Public Pix discount", () => {
  it("always enables the 10 percent public discount without card configuration", () => {
    assert.equal(PUBLIC_PIX_DISCOUNT_ENABLED, true);
    assert.equal(PIX_DISCOUNT, 0.1);
    const totals = checkoutTotals({ products: 180, frete: 0, method: "pix", pixDiscount: PUBLIC_PIX_DISCOUNT_ENABLED });
    assert.equal(totals.discount, 1800);
    assert.equal(totals.total, 16200);
  });
  it("keeps shipping outside the discount", () => {
    const totals = checkoutTotals({ products: 180, frete: 20, method: "pix", pixDiscount: PUBLIC_PIX_DISCOUNT_ENABLED });
    assert.equal(totals.discount, 1800);
    assert.equal(totals.frete, 2000);
    assert.equal(totals.total, 18200);
  });
  it("does not give the Pix discount to cards", () => {
    const totals = checkoutTotals({ products: 180, frete: 20, method: "card", pixDiscount: PUBLIC_PIX_DISCOUNT_ENABLED });
    assert.equal(totals.discount, 0);
    assert.equal(totals.total, 20000);
  });
});