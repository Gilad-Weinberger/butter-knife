import "server-only";
import type { Meta } from "@/shared/contracts/common";
import type { AppError } from "./errors";

/** A handler's successful result, rendered into the `{ data, meta }` envelope. */
export interface Reply<T> {
  readonly __reply: true;
  data: T;
  status: number;
  headers?: Record<string, string>;
  meta?: Omit<Meta, "requestId">;
}

export function reply<T>(data: T, init: { status?: number; headers?: Record<string, string>; meta?: Omit<Meta, "requestId"> } = {}): Reply<T> {
  return { __reply: true, data, status: init.status ?? 200, headers: init.headers, meta: init.meta };
}

export function isReply(value: unknown): value is Reply<unknown> {
  return typeof value === "object" && value !== null && (value as { __reply?: unknown }).__reply === true;
}

const BASE_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
};

export function jsonEnvelope<T>(r: Reply<T>, requestId: string): Response {
  if (r.status === 204) {
    return new Response(null, { status: 204, headers: { "cache-control": "private, no-store", "x-request-id": requestId, ...r.headers } });
  }
  return new Response(JSON.stringify({ data: r.data, meta: { requestId, ...r.meta } }), {
    status: r.status,
    headers: { ...BASE_HEADERS, "x-request-id": requestId, ...r.headers },
  });
}

export function errorEnvelope(err: AppError, requestId: string): Response {
  const body: Record<string, unknown> = { code: err.code, message: err.message };
  if (err.details !== undefined) body.details = err.details;
  return new Response(JSON.stringify({ error: body, meta: { requestId } }), {
    status: err.status,
    headers: { ...BASE_HEADERS, "x-request-id": requestId, ...err.headers },
  });
}
