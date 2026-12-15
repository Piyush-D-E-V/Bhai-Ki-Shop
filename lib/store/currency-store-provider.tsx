"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { formatPrice, USD_TO_INR_RATE, type CurrencyCode } from "@/lib/utils";

const CURRENCY_STORAGE_KEY = "bhai-ki-shop-currency";
const USD_PRICE_REGEX =
  /(?:US)?\$\s?(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?/g;
const TRAILING_DOLLAR_REGEX = /^(.*)(?:US)?\$(\s*)$/;
const LEADING_NUMBER_REGEX =
  /^(\s*)(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?(.*)$/;

const IGNORED_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEXTAREA",
  "INPUT",
]);

interface PriceNodeRecord {
  usd: string;
  inr: string;
  isSplitSymbol?: boolean;
}

const priceNodeMap = new WeakMap<Text, PriceNodeRecord>();

function formatConvertedNumber(
  whole: string,
  decimals?: string
): string | null {
  const numeric = Number.parseFloat(
    `${whole.replace(/,/g, "")}${decimals ? `.${decimals}` : ""}`
  );
  if (Number.isNaN(numeric)) return null;

  const converted = numeric * USD_TO_INR_RATE;
  return converted.toLocaleString("en-IN", {
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

function convertUsdTextToInr(text: string): string {
  return text.replace(
    USD_PRICE_REGEX,
    (match, whole: string, decimals?: string) => {
      const formatted = formatConvertedNumber(whole, decimals);
      return formatted ? `₹${formatted}` : match;
    }
  );
}

function shouldSkipNode(node: Text): boolean {
  const parent = node.parentElement;
  if (!parent) return true;
  if (IGNORED_TAGS.has(parent.tagName)) return true;
  if (parent.closest("[data-currency-ignore='true']")) return true;
  return false;
}

function areCloseNodes(a: Text, b: Text): boolean {
  const parentA = a.parentElement;
  const parentB = b.parentElement;
  if (!parentA || !parentB) return false;
  if (parentA === parentB) return true;
  if (parentA.parentElement && parentA.parentElement === parentB.parentElement) {
    return true;
  }
  return false;
}

function syncRoot(root: Node, currency: CurrencyCode) {
  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();

  while (current) {
    const textNode = current as Text;
    if (!shouldSkipNode(textNode) && (textNode.nodeValue ?? "").trim() !== "") {
      textNodes.push(textNode);
    }
    current = walker.nextNode();
  }

  for (let i = 0; i < textNodes.length; i++) {
    const node = textNodes[i];
    const currentText = node.nodeValue ?? "";

    // Case 1: Single text node like "$59.00" or "Total: $120.50"
    USD_PRICE_REGEX.lastIndex = 0;
    if (USD_PRICE_REGEX.test(currentText)) {
      USD_PRICE_REGEX.lastIndex = 0;
      const inrText = convertUsdTextToInr(currentText);
      priceNodeMap.set(node, { usd: currentText, inr: inrText });

      if (currency === "INR" && node.nodeValue !== inrText) {
        node.nodeValue = inrText;
      }
      continue;
    }

    // Case 2: Split nodes like "$<!-- -->59.00" or <span>$</span><span>59.00</span>
    const nextNode = textNodes[i + 1];
    const existingSymbol = priceNodeMap.get(node);
    const trailingDollarMatch = currentText.match(TRAILING_DOLLAR_REGEX);

    if (
      nextNode &&
      areCloseNodes(node, nextNode) &&
      (trailingDollarMatch ||
        (existingSymbol?.isSplitSymbol && currentText === existingSymbol.inr))
    ) {
      const nextText = nextNode.nodeValue ?? "";
      const existingAmount = priceNodeMap.get(nextNode);

      if (trailingDollarMatch) {
        const numberMatch = nextText.match(LEADING_NUMBER_REGEX);
        if (numberMatch) {
          const [, lead, whole, decimals, tail] = numberMatch;
          const formatted = formatConvertedNumber(whole, decimals);
          if (formatted) {
            const [, prefix, suffix] = trailingDollarMatch;
            const inrSymbol = `${prefix}₹${suffix}`;
            const inrAmount = `${lead}${formatted}${tail}`;

            priceNodeMap.set(node, {
              usd: currentText,
              inr: inrSymbol,
              isSplitSymbol: true,
            });
            priceNodeMap.set(nextNode, {
              usd: nextText,
              inr: inrAmount,
            });

            if (currency === "INR") {
              if (node.nodeValue !== inrSymbol) node.nodeValue = inrSymbol;
              if (nextNode.nodeValue !== inrAmount) {
                nextNode.nodeValue = inrAmount;
              }
            }
            i++;
            continue;
          }
        }
      } else if (existingSymbol?.isSplitSymbol) {
        if (currency === "USD") {
          if (node.nodeValue !== existingSymbol.usd) {
            node.nodeValue = existingSymbol.usd;
          }
          if (existingAmount && nextText === existingAmount.inr) {
            if (nextNode.nodeValue !== existingAmount.usd) {
              nextNode.nodeValue = existingAmount.usd;
            }
          }
          i++;
          continue;
        } else if (
          currency === "INR" &&
          (!existingAmount || nextText !== existingAmount.inr)
        ) {
          // React updated the USD amount while still in INR mode
          const numberMatch = nextText.match(LEADING_NUMBER_REGEX);
          if (numberMatch) {
            const [, lead, whole, decimals, tail] = numberMatch;
            const formatted = formatConvertedNumber(whole, decimals);
            if (formatted) {
              const inrAmount = `${lead}${formatted}${tail}`;
              priceNodeMap.set(nextNode, {
                usd: nextText,
                inr: inrAmount,
              });
              if (nextNode.nodeValue !== inrAmount) {
                nextNode.nodeValue = inrAmount;
              }
              i++;
              continue;
            }
          }
        }
      }
    }

    // Case 3: Restore previously converted node back to USD
    const existing = priceNodeMap.get(node);
    if (!existing) continue;

    if (currentText === existing.inr) {
      if (currency === "USD" && node.nodeValue !== existing.usd) {
        node.nodeValue = existing.usd;
      }
    } else if (currentText !== existing.usd) {
      priceNodeMap.delete(node);
    }
  }
}

interface CurrencyContextValue {
  currency: CurrencyCode;
  setCurrency: (currency: CurrencyCode) => void;
  toggleCurrency: () => void;
  formatCurrencyPrice: (amount: number | null | undefined) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<CurrencyCode>("USD");

  useEffect(() => {
    const saved = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    if (saved === "USD" || saved === "INR") {
      setCurrencyState(saved);
    }

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === CURRENCY_STORAGE_KEY &&
        (event.newValue === "USD" || event.newValue === "INR")
      ) {
        setCurrencyState(event.newValue);
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;

    let isSyncing = false;
    let rafId: number | null = null;

    const runSync = () => {
      if (isSyncing) return;
      isSyncing = true;
      try {
        syncRoot(document.body, currency);
        observer.takeRecords();
      } finally {
        isSyncing = false;
      }
    };

    const scheduleSync = () => {
      if (isSyncing || rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        runSync();
      });
    };

    const observer = new MutationObserver(() => {
      scheduleSync();
    });

    runSync();
    scheduleSync();

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => {
      observer.disconnect();
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [currency]);

  const setCurrency = (next: CurrencyCode) => {
    setCurrencyState(next);
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, next);
  };

  const toggleCurrency = () => {
    setCurrency(currency === "USD" ? "INR" : "USD");
  };

  const formatCurrencyPrice = (amount: number | null | undefined) => {
    return formatPrice(amount, currency);
  };

  return (
    <CurrencyContext.Provider
      value={{ currency, setCurrency, toggleCurrency, formatCurrencyPrice }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) {
    throw new Error("useCurrency must be used within a CurrencyProvider");
  }
  return context;
}