"use client";

import { useCurrency } from "@/lib/store/currency-store-provider";

interface PriceProps {
  amount: number | null | undefined;
  className?: string;
}

export function Price({ amount, className }: PriceProps) {
  const { formatCurrencyPrice } = useCurrency();

  return <span className={className}>{formatCurrencyPrice(amount)}</span>;
}