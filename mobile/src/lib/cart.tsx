// The cart, kept on the phone like the website's. Only listing ids and
// quantities are kept; prices, stock and what can be paid come from the
// server's quote every time the cart or checkout opens.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { load, save } from "./storage";

export type Line = { id: number; qty: number };
type Ctx = {
  lines: Line[];
  count: number;
  add: (id: number, qty?: number) => void;
  setQty: (id: number, qty: number) => void;
  remove: (id: number) => void;
  clear: () => void;
  // Only these lines (a "Buy now" checks out one listing on its own).
  quote: (only?: Line[]) => Promise<Quote>;
};

export type Quote = {
  items: { id: number; available: boolean; title: string; location: string; thumb_path: string | null; price: number; price_unit: string; max: number; quantity: number; adjusted: boolean; line_total: number; seller_label: string; animal_name: string; pickup_label?: string | null }[];
  total: number;
  sellers: number;
  payment: { provider: string | null; operators: string[]; methods: string[] };
  transport: { offered: boolean; reason?: string };
};

const CartContext = createContext<Ctx | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLines] = useState<Line[]>([]);

  useEffect(() => {
    load<Line[]>("cart", []).then((l) => setLines(Array.isArray(l) ? l : []));
  }, []);

  const write = useCallback((next: Line[]) => {
    setLines(next);
    save("cart", next);
  }, []);

  const add = useCallback((id: number, qty = 1) => {
    setLines((cur) => {
      const has = cur.find((l) => l.id === id);
      const next = has ? cur.map((l) => (l.id === id ? { ...l, qty: l.qty + qty } : l)) : [...cur, { id, qty }];
      save("cart", next);
      return next;
    });
    // For Business Analytics, as the website does.
    api(null, "/api/track/cart", { body: { id } }).catch(() => null);
  }, []);

  const setQty = useCallback((id: number, qty: number) => {
    setLines((cur) => {
      const next = qty > 0 ? cur.map((l) => (l.id === id ? { ...l, qty } : l)) : cur.filter((l) => l.id !== id);
      save("cart", next);
      return next;
    });
  }, []);

  const remove = useCallback((id: number) => setQty(id, 0), [setQty]);
  const clear = useCallback(() => write([]), [write]);

  const quote = useCallback(async (only?: Line[]) => {
    const { data } = await api<Quote>(null, "/api/checkout/quote", { body: { items: only || lines } });
    return data;
  }, [lines]);

  const value = useMemo(() => ({ lines, count: lines.length, add, setQty, remove, clear, quote }), [lines, add, setQty, remove, clear, quote]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart outside CartProvider");
  return ctx;
}
