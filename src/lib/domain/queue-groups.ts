import type { OrderRow } from "@/lib/types";

export function storeNameOf(order: OrderRow) {
  return order.store_name?.trim() || "Sem loja";
}

export function sellerNameOf(order: OrderRow) {
  return order.seller_name?.trim() || "Sem vendedora";
}

export function groupByStoreThenSeller(orders: OrderRow[]) {
  const stores: string[] = [];
  const byStore = new Map<string, OrderRow[]>();
  for (const order of orders) {
    const store = storeNameOf(order);
    if (!byStore.has(store)) {
      stores.push(store);
      byStore.set(store, []);
    }
    byStore.get(store)!.push(order);
  }
  return stores.map((store) => {
    const sellers: string[] = [];
    const bySeller = new Map<string, OrderRow[]>();
    for (const order of byStore.get(store) ?? []) {
      const seller = sellerNameOf(order);
      if (!bySeller.has(seller)) {
        sellers.push(seller);
        bySeller.set(seller, []);
      }
      bySeller.get(seller)!.push(order);
    }
    return { store, sellers: sellers.map((seller) => ({ seller, orders: bySeller.get(seller) ?? [] })) };
  });
}
