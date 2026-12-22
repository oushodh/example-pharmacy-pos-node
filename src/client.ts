import { Oushodh } from "@oushodh/sdk";
import type { MedicineDetail, Meta, Page, SearchResult } from "@oushodh/sdk";

/** The SDK calls this example makes. Tests pass a fake with the same shape. */
export interface Api {
  search(q: string, params?: { limit?: number }): Promise<SearchResult>;
  getMedicine(ref: string): Promise<MedicineDetail>;
  meta(): Promise<Meta>;
  listMedicines(params: { limit?: number; cursor?: string; updatedSince?: string }): Promise<Page>;
}

/** The key comes from OUSHODH_API_KEY. The SDK retries 429 rate_limited (with Retry-After), 5xx and network errors itself. */
export function createClient(): Oushodh {
  return new Oushodh({ baseUrl: process.env.OUSHODH_BASE_URL || undefined, maxRetries: 2, timeout: 8_000 });
}
