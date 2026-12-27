import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";

const MAX_BODY = 64 * 1024;

const file = (name: string, type: string) => ({ type, body: readFileSync(new URL(`../public/${name}`, import.meta.url)) });

/** The files in public/ that the browser may ask for. */
export const FILES: Record<string, { type: string; body: Buffer }> = {
  "/style.css": file("style.css", "text/css; charset=utf-8"),
  "/": file("counter.html", "text/html; charset=utf-8"),
  "/counter.js": file("counter.js", "text/javascript; charset=utf-8"),
  "/medicine-search.js": file("medicine-search.js", "text/javascript; charset=utf-8"),
};

export function send(res: ServerResponse, status: number, type: string, body: string | Uint8Array): void {
  res.writeHead(status, {
    "content-type": type,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
  });
  res.end(body);
}

export const sendJson = (res: ServerResponse, status: number, body: unknown) =>
  send(res, status, "application/json", JSON.stringify(body));

/** False for a request that another site sent. A browser adds Origin to every POST; curl sends none. */
export function sameSite(req: IncomingMessage): boolean {
  const { origin, host } = req.headers;
  return !origin || (URL.canParse(origin) && new URL(origin).host === host);
}

export async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error("The body is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
