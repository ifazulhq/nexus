import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { logger } from "@/lib/logging";
import type {
  ApiErrorCode,
  ApiErrorResponse,
  ApiPaginatedResponse,
  ApiSuccessResponse,
} from "@/types/api";

export class AppError extends Error {
  public readonly code: ApiErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: ApiErrorCode,
    message: string,
    statusCode: number,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function generateRequestId(): string {
  return randomUUID();
}

export function jsonSuccess<T>(
  data: T,
  options?: { status?: number; requestId?: string; headers?: HeadersInit },
): NextResponse<ApiSuccessResponse<T>> {
  const requestId = options?.requestId ?? generateRequestId();
  return NextResponse.json(
    {
      data,
      meta: { requestId },
    },
    {
      status: options?.status ?? 200,
      headers: {
        "x-request-id": requestId,
        ...options?.headers,
      },
    },
  );
}

export function jsonPaginated<T>(
  data: T[],
  pagination: { nextCursor: string | null; hasMore: boolean },
  options?: { status?: number; requestId?: string },
): NextResponse<ApiPaginatedResponse<T>> {
  const requestId = options?.requestId ?? generateRequestId();
  return NextResponse.json(
    {
      data,
      meta: {
        requestId,
        nextCursor: pagination.nextCursor,
        hasMore: pagination.hasMore,
      },
    },
    {
      status: options?.status ?? 200,
      headers: { "x-request-id": requestId },
    },
  );
}

export function jsonError(
  code: ApiErrorCode,
  message: string,
  statusCode: number,
  options?: { details?: Record<string, unknown>; requestId?: string },
): NextResponse<ApiErrorResponse> {
  const requestId = options?.requestId ?? generateRequestId();
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(options?.details ? { details: options.details } : {}),
        requestId,
      },
    },
    {
      status: statusCode,
      headers: { "x-request-id": requestId },
    },
  );
}

/**
 * Converts unknown errors into safe API error envelopes without exposing raw database or stack details.
 */
export function handleRouteError(
  error: unknown,
  requestId: string = generateRequestId(),
): NextResponse<ApiErrorResponse> {
  if (error instanceof AppError) {
    return jsonError(error.code, error.message, error.statusCode, {
      details: error.details,
      requestId,
    });
  }

  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const path = issue.path.join(".") || "_root";
      const list = fieldErrors[path] ?? [];
      list.push(issue.message);
      fieldErrors[path] = list;
    }
    return jsonError("VALIDATION_ERROR", "Please check the submitted fields.", 400, {
      details: { fields: fieldErrors },
      requestId,
    });
  }

  logger.error("Unhandled API route error", { requestId, error });
  return jsonError("INTERNAL_ERROR", "An unexpected error occurred. Please try again later.", 500, {
    requestId,
  });
}
