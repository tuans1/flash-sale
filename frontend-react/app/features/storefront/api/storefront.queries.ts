import { queryOptions } from "@tanstack/react-query";
import { storefrontApi } from "~/features/storefront/api/storefront.api";

export const storefrontKeys = {
  all: (userId: string) => ["storefront", userId] as const,
  sales: (userId: string, page: number) =>
    [...storefrontKeys.all(userId), "sales", page] as const,
  sale: (userId: string, id: string) =>
    [...storefrontKeys.all(userId), "sale", id] as const,
  orders: (userId: string, page: number) =>
    [...storefrontKeys.all(userId), "orders", page] as const,
  order: (userId: string, id: string) =>
    [...storefrontKeys.all(userId), "order", id] as const,
};

export const salesOptions = (userId: string, page: number) =>
  queryOptions({
    queryKey: storefrontKeys.sales(userId, page),
    queryFn: ({ signal }) => storefrontApi.sales(page, signal),
    refetchInterval: 15_000,
  });

export const saleOptions = (userId: string, id: string) =>
  queryOptions({
    queryKey: storefrontKeys.sale(userId, id),
    queryFn: ({ signal }) => storefrontApi.sale(id, signal),
    refetchInterval: 5_000,
  });

export const ordersOptions = (userId: string, page: number) =>
  queryOptions({
    queryKey: storefrontKeys.orders(userId, page),
    queryFn: ({ signal }) => storefrontApi.orders(page, signal),
    refetchInterval: (query) =>
      query.state.data?.items.some((order) => order.status === "PENDING")
        ? 10_000
        : false,
  });

export const orderOptions = (userId: string, id: string) =>
  queryOptions({
    queryKey: storefrontKeys.order(userId, id),
    queryFn: ({ signal }) => storefrontApi.order(id, signal),
    refetchInterval: (query) =>
      query.state.data?.status === "PENDING" ? 5_000 : false,
  });
