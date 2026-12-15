"use client";

import { useCurrency } from "@/lib/store/currency-store-provider";
import type { CurrencyCode } from "@/lib/utils";

export function CurrencyToggle() {
  const { currency, setCurrency } = useCurrency();

  const options: { code: CurrencyCode; label: string }[] = [
    { code: "USD", label: "$ USD" },
    { code: "INR", label: "₹ INR" },
  ];

  return (
    <div
      className="inline-flex items-center rounded-[10px] border-2 border-border bg-background p-1 shadow-[4px_4px_0px_var(--border)]"
      role="group"
      aria-label="Select currency"
    >
      {options.map((option) => {
        const isActive = currency === option.code;
        return (
          <button
            key={option.code}
            type="button"
            onClick={() => setCurrency(option.code)}
            className={`rounded-[6px] px-3 py-1.5 text-xs font-black uppercase tracking-tight transition-all cursor-pointer ${
              isActive
                ? "border-2 border-black bg-yellow-400 text-black"
                : "border-2 border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}