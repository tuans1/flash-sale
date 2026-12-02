import type { FlashSale } from "~/features/storefront/types/storefront.types";

export function saleAvailability(sale: FlashSale, now: number) {
  if (sale.status === "CANCELLED") return "Cancelled";
  if (sale.status === "DRAFT") return "Unavailable";
  if (sale.status === "ENDED" || now >= Date.parse(sale.endAt)) return "Ended";
  if (sale.status === "SCHEDULED" || now < Date.parse(sale.startAt))
    return "Upcoming";
  if (sale.product.status !== "ACTIVE") return "Product unavailable";
  if (!sale.inventory || sale.inventory.availableQuantity <= 0)
    return "Sold out";
  return "Live";
}

export function formatAmount(amount: string) {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount));
}

export function formatDate(value: string) {
  return (
    new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(value)) + " UTC"
  );
}

export function remainingTime(expiresAt: string, now: number) {
  const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
