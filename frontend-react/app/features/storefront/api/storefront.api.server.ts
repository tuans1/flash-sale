import { httpClient } from "~/shared/lib/http-client";
import type {
  FlashSale,
  Order,
  Page,
} from "~/features/storefront/types/storefront.types";

const authorization = (token: string) => ({ Authorization: `Bearer ${token}` });

export const storefrontServerApi = {
  async sales(token: string, page: number): Promise<Page<FlashSale>> {
    const { data } = await httpClient.get<Page<FlashSale>>("/flash-sales", {
      headers: authorization(token),
      params: { page },
    });
    return data;
  },
  async sale(token: string, id: string): Promise<FlashSale> {
    const { data } = await httpClient.get<FlashSale>(`/flash-sales/${id}`, {
      headers: authorization(token),
    });
    return data;
  },
  async orders(token: string, page: number): Promise<Page<Order>> {
    const { data } = await httpClient.get<Page<Order>>("/orders", {
      headers: authorization(token),
      params: { page },
    });
    return data;
  },
  async order(token: string, id: string): Promise<Order> {
    const { data } = await httpClient.get<Order>(`/orders/${id}`, {
      headers: authorization(token),
    });
    return data;
  },
  async purchase(
    token: string,
    id: string,
    quantity: number,
    key: string,
  ): Promise<Order> {
    const { data } = await httpClient.post<Order>(
      `/flash-sales/${id}/purchase`,
      { quantity },
      { headers: { ...authorization(token), "Idempotency-Key": key } },
    );
    return data;
  },
  async transition(
    token: string,
    id: string,
    intent: "confirm" | "cancel",
  ): Promise<Order> {
    const { data } = await httpClient.post<Order>(
      `/orders/${id}/${intent}`,
      undefined,
      {
        headers: authorization(token),
      },
    );
    return data;
  },
};
