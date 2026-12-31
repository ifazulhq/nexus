export interface SourcedProductResult {
  title: string;
  merchant: string;
  price: string;
  currency: string;
  availability: string;
  rating?: number | null;
  productUrl?: string | null;
  sourceProvider: string;
  observedAtIso: string;
}

export interface ProductSearchResponse {
  configured: boolean;
  providerName: string | null;
  items: SourcedProductResult[];
  message: string;
}

/**
 * Pluggable external product discovery adapter.
 * Honestly reports unconfigured until an approved product API key is connected —
 * never fabricates prices, stock status, or reviews.
 */
export async function searchProductsExternal(query: string): Promise<ProductSearchResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      configured: false,
      providerName: null,
      items: [],
      message:
        "Enter a search query. No external product search provider is configured in this environment.",
    };
  }
  return {
    configured: false,
    providerName: null,
    items: [],
    message:
      "No product search provider configured — add items manually to lists, wishlists, or price watches. NEXUS never fabricates prices, stock, or ratings.",
  };
}
