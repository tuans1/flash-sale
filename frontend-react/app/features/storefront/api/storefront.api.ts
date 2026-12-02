import { href } from "react-router";
import { httpClient } from "~/shared/lib/http-client";
import type {
  FlashSale,
  Order,
  Page,
} from "~/features/storefront/types/storefront.types";

async function read<T>(
  params: Record<string, string | number>,
  signal?: AbortSignal,
): Promise<T> {
  const { data } = await httpClient.get<T>(href("/api/storefront"), {
    baseURL: "/",
    params,
    signal,
  });
  return data;
}

export const storefrontApi = {
  sales: (page: number, signal?: AbortSignal) =>
    read<Page<FlashSale>>({ view: "sales", page }, signal),
  sale: (id: string, signal?: AbortSignal) =>
    read<FlashSale>({ view: "sale", id }, signal),
  orders: (page: number, signal?: AbortSignal) =>
    read<Page<Order>>({ view: "orders", page }, signal),
  order: (id: string, signal?: AbortSignal) =>
    read<Order>({ view: "order", id }, signal),
};
