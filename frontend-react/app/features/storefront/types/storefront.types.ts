export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FlashSale {
  id: string;
  name: string;
  salePrice: string;
  startAt: string;
  endAt: string;
  status: "DRAFT" | "SCHEDULED" | "ACTIVE" | "ENDED" | "CANCELLED";
  maxQuantityPerUser: number;
  product: {
    id: string;
    name: string;
    description: string | null;
    status: "ACTIVE" | "INACTIVE";
  };
  inventory: {
    totalQuantity: number;
    availableQuantity: number;
    reservedQuantity: number;
    soldQuantity: number;
  } | null;
}

export interface Order {
  id: string;
  flashSaleId: string;
  status: "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
  totalAmount: string;
  createdAt: string;
  updatedAt: string;
  items: {
    id: string;
    productId: string;
    productNameSnapshot: string;
    unitPriceSnapshot: string;
    quantity: number;
    subtotal: string;
  }[];
  reservation: {
    id: string;
    quantity: number;
    status: "ACTIVE" | "CONFIRMED" | "RELEASED" | "EXPIRED";
    expiresAt: string;
  };
}

export interface PurchaseResult {
  error: string;
  idempotencyKey: string;
  quantity: string;
  retryable: boolean;
}
