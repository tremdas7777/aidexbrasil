/**
 * Regras de preço por forma de pagamento (usadas no servidor para cobrar e no cliente só para exibir).
 * Preço de tabela = cartão. Pix tem desconto sobre os produtos (o frete não entra no desconto).
 */
export const PIX_DISCOUNT = 0.1;
export const PUBLIC_PIX_DISCOUNT_ENABLED = true;
export const CARD_MAX_INSTALLMENTS = 1;

export type PayMethod = "pix" | "card";

/**
 * Valores em centavos. `products` = plano + order bump, já sem desconto.
 * `pixDiscount`: o checkout público usa PUBLIC_PIX_DISCOUNT_ENABLED, independentemente do cartão.
 */
export function checkoutTotals(o: {
  products: number;
  frete: number;
  method: PayMethod;
  pixDiscount: boolean;
}) {
  const products = Math.round(o.products * 100);
  const frete = Math.round(o.frete * 100);
  const discount = o.method === "pix" && o.pixDiscount ? Math.round(products * PIX_DISCOUNT) : 0;
  return { products, frete, discount, total: products - discount + frete };
}
