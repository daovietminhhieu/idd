
import type { ErrorRequestHandler } from "express";
import { Prisma } from "@prisma/client";

import { env } from "../../config/env.js";
import { AppError } from "../errors/app-error.js";

export const errorMiddleware: ErrorRequestHandler = (
  error,
  _req,
  res,
  _next,
) => {
  const isAppError = error instanceof AppError;

  const isPrismaKnownError =
    error instanceof Prisma.PrismaClientKnownRequestError;

  const isTransactionConflict =
    isPrismaKnownError && error.code === "P2034";

  const statusCode = isAppError
    ? error.statusCode
    : isTransactionConflict
      ? 409
      : 500;

  const message = isAppError
    ? error.message
    : isTransactionConflict
      ? "Dữ liệu vừa được thay đổi bởi một thao tác khác. Vui lòng tải lại và thử lại."
      : "Internal server error";

  const code = isAppError
    ? error.code
    : isTransactionConflict
      ? "TRANSACTION_CONFLICT"
      : "INTERNAL_SERVER_ERROR";

  if (!isAppError && !isTransactionConflict) {
    console.error(error);
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(env.NODE_ENV === "development" && !isAppError
        ? { stack: error instanceof Error ? error.stack : undefined }
        : {}),
    },
    timestamp: new Date().toISOString(),
  });
};
