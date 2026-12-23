import "server-only";
import { ERROR_STATUS, type ErrorCode } from "@/shared/contracts/common";

/**
 * Services throw AppError; the route() wrapper maps it to an HTTP status and
 * the error envelope. Raw database errors never reach the client.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;
  readonly headers?: Record<string, string>;

  constructor(code: ErrorCode, message?: string, details?: unknown, headers?: Record<string, string>) {
    super(message ?? defaultMessage(code));
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.details = details;
    this.headers = headers;
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

/** 404 for both "doesn't exist" and "exists but isn't yours" (PRD §10.3). */
export function notFound(what = "Resource"): AppError {
  return new AppError("not_found", `${what} not found`);
}

function defaultMessage(code: ErrorCode): string {
  switch (code) {
    case "unauthenticated":
      return "Sign in to continue";
    case "forbidden":
      return "You can't do that";
    case "csrf":
      return "Request blocked";
    case "not_found":
      return "Not found";
    case "version_conflict":
      return "This item changed since you loaded it";
    case "rate_limited":
      return "Too many requests, try again soon";
    case "validation_failed":
      return "Some fields are invalid";
    case "payload_too_large":
      return "Request is too large";
    case "upstream_error":
      return "An upstream service failed";
    case "maintenance":
      return "Temporarily unavailable";
    default:
      return code.replaceAll("_", " ");
  }
}

/** Maps a PostgREST / Postgres error to an AppError without leaking details. */
export function fromDbError(error: { code?: string; message?: string } | null | undefined, what = "Resource"): AppError {
  const code = error?.code;
  if (code === "PGRST116") return notFound(what); // no rows for .single()
  if (code === "23505") return new AppError("conflict", `${what} already exists`);
  if (code === "23503" || code === "23514" || code === "22P02" || code === "22007") {
    return new AppError("validation_failed");
  }
  if (code === "PT429") return new AppError("rate_limited"); // private.limit_app_token_writes
  if (code === "42501") return notFound(what); // RLS denial: don't reveal existence
  return new AppError("internal");
}
