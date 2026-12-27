import { Oushodh } from "@oushodh/sdk";
import type { MedicineDetail, Meta, OushodhOptions, Page, SearchResult } from "@oushodh/sdk";

type Fetch = NonNullable<OushodhOptions["fetch"]>;

/** The SDK calls this example makes. Tests pass a fake with the same shape. */
export interface Api {
  search(q: string, params?: { limit?: number }): Promise<SearchResult>;
  getMedicine(ref: string): Promise<MedicineDetail>;
  meta(): Promise<Meta>;
  listMedicines(params: { limit?: number; cursor?: string; updatedSince?: string }): Promise<Page>;
}

/** Null without OUSHODH_API_KEY, so the app still starts and can say what to do. */
export function createClient(send: Fetch = fetch): Oushodh | null {
  if (!process.env.OUSHODH_API_KEY) return null;
  return new Oushodh({ baseUrl: process.env.OUSHODH_BASE_URL || undefined, timeout: 8_000, maxRetries: 1, fetch: pageFetch(send) });
}

/** For check-changes: nobody waits for it, so the SDK may wait the whole Retry-After. */
export const createJobClient = (): Oushodh | null =>
  process.env.OUSHODH_API_KEY
    ? new Oushodh({ baseUrl: process.env.OUSHODH_BASE_URL || undefined, timeout: 8_000, maxRetries: 2 })
    : null;

/** Logs each failed answer, and keeps a page from waiting for a minute. */
const pageFetch =
  (send: Fetch): Fetch =>
  async (url, init) => {
    const res = await send(url, init);
    if (res.ok) return res;

    const code = (await res.clone().json().catch(() => null))?.error?.code ?? "-";
    console.error(`oushodh ${new URL(url).pathname}: ${res.status} ${code} request ${res.headers.get("x-request-id") ?? "-"}`);

    // The SDK waits the whole Retry-After of a rate_limited, up to a minute. It does not retry a 429 without a code.
    const tooLong = res.status === 429 && !(Number(res.headers.get("retry-after") ?? Infinity) <= 5);
    return tooLong ? new Response(null, { status: 429 }) : res;
  };
