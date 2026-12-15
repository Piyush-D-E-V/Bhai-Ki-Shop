import { tool } from "ai";
import { z } from "zod";

import { sanityFetch } from "@/sanity/lib/live";
import { AI_SEARCH_PRODUCTS_QUERY } from "@/sanity/queries/products";
import { formatPrice } from "@/lib/utils";
import { getStockMessage, getStockStatus } from "@/lib/constants/stock";
import { COLOR_VALUES, MATERIAL_VALUES } from "@/lib/constants/filters";

import type { AI_SEARCH_PRODUCTS_QUERYResult } from "@/sanity.types";
import type { SearchProduct } from "@/lib/ai/types";
import { Any } from "next-sanity";

const productSearchSchema = z.object({
  query: z
    .string()
    .optional()
    .default("")
    .describe(
      "Search term to find clothing or accessories by name, description, or category (e.g., 'graphic tee', 'hoodie', 'keychain')",
    ),

  category: z
    .string()
    .optional()
    .default("")
    .describe(
      "Filter by category slug (e.g., 't-shirts', 'hoodies', 'shoes', 'accessories')",
    ),

  material: z
    .enum(MATERIAL_VALUES)
    .optional()
    .describe("Filter by material type"),

  color: z.enum(COLOR_VALUES).optional().describe("Filter by color"),

  minPrice: z
    .number()
    .optional()
    .default(0)
    .describe("Minimum price in USD (e.g., 20)"),

  maxPrice: z
    .number()
    .optional()
    .default(0)
    .describe("Maximum price in USD (e.g., 100). Use 0 for no maximum."),
});

export const searchProductsTool = tool({
  description:
    "Search for available in-stock clothing and accessories in the store. Can search by name, description, or category, and filter by material, color, and price range. Only returns available products in stock.",

  inputSchema: productSearchSchema,

  execute: async ({ query, category, material, color, minPrice, maxPrice }) => {
    console.log("[SearchProducts] Query received:", {
      query,
      category,
      material,
      color,
      minPrice,
      maxPrice,
    });

    try {
      const { data } = await sanityFetch({
        query: AI_SEARCH_PRODUCTS_QUERY,

        params: {
          searchQuery: query || "",
          categorySlug: category || "",

          material: material || "",
          color: color || "",

          minPrice: minPrice || 0,
          maxPrice: maxPrice || 0,
        },
      });

      const products = (data as AI_SEARCH_PRODUCTS_QUERYResult).filter(
        (product) => (product.stock ?? 0) > 0,
      );

      console.log("[SearchProducts] Available products found:", products.length);

      if (products.length === 0) {
        return {
          found: false,
          message:
            "Error: Product not found. No available matching product exists in the store. Do not retry with empty or broader filters and do not show any products.",
          products: [],
          filters: {
            query,
            category,
            material,
            color,
            minPrice,
            maxPrice,
          },
        };
      }

      // Overrode product typing here to bypass missing TS definitions and inject ratings
      const formattedProducts = products.map((product: Any) => {
        const reviews = product.reviews || [];
        const averageRating = reviews.length > 0 
          ? Number((reviews.reduce((acc: number, curr: any) => acc + curr.rating, 0) / reviews.length).toFixed(1))
          : null;

        return {
          id: product._id,
          name: product.name ?? null,
          slug: product.slug ?? null,
          description: product.description ?? null,
          price: product.price ?? null,
          priceFormatted:
            product.price != null ? formatPrice(product.price) : null,
          category: product.category?.title ?? null,
          categorySlug: product.category?.slug ?? null,
          material: product.material ?? null,
          color: product.color as "black" | "white" | "silver" | "rgb" | null,
          dimensions: product.dimensions ?? null,
          stockCount: product.stock ?? 0,
          stockStatus: getStockStatus(product.stock),
          stockMessage: getStockMessage(product.stock),
          featured: product.featured ?? false,
          assemblyRequired: product.assemblyRequired ?? false,
          imageUrl: product.images?.asset?.url ?? null,
          productUrl: product.slug ? `/products/${product.slug}` : null,
          averageRating,
          reviewCount: reviews.length,
        };
      }) as (SearchProduct & { averageRating?: number | null; reviewCount?: number })[];

      return {
        found: true,
        message: `Found ${products.length} available product${
          products.length === 1 ? "" : "s"
        } matching your search.`,
        totalResults: products.length,
        products: formattedProducts,
        filters: {
          query,
          category,
          material,
          color,
          minPrice,
          maxPrice,
        },
      };
    } catch (error) {
      console.error("[SearchProducts] Error:", error);

      return {
        found: false,
        message: "Error: Product not found.",
        products: [],
        error: error instanceof Error ? error.message : "Unknown error",
        filters: {
          query,
          category,
          material,
          color,
          minPrice,
          maxPrice,
        },
      };
    }
  },
});