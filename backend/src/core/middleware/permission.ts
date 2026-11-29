import type { RequestHandler } from "express";

import { AppError } from "../errors/app-error.js";

export function requirePermission(
  ...requiredPermissions: string[]
): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(
        new AppError("Authentication required", 401, "UNAUTHENTICATED"),
      );
    }

    const hasAllPermissions = requiredPermissions.every((permission) =>
      req.auth!.permissions.includes(permission),
    );

    if (!hasAllPermissions) {
      return next(
        new AppError(
          "You do not have permission to perform this action",
          403,
          "FORBIDDEN",
        ),
      );
    }

    next();
  };
}

export function requireAnyPermission(
  ...requiredPermissions: string[]
): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) {
      return next(
        new AppError("Authentication required", 401, "UNAUTHENTICATED"),
      );
    }

    const hasAnyPermission = requiredPermissions.some((permission) =>
      req.auth!.permissions.includes(permission),
    );

    if (!hasAnyPermission) {
      return next(
        new AppError(
          "You do not have permission to perform this action",
          403,
          "FORBIDDEN",
        ),
      );
    }

    next();
  };
}

export function requireRole(...requiredRoles: string[]): RequestHandler {
  const normalizedRoles = requiredRoles.map((role) => role.toUpperCase());

  return (req, _res, next) => {
    if (!req.auth) {
      return next(
        new AppError("Authentication required", 401, "UNAUTHENTICATED"),
      );
    }

    const hasRequiredRole = req.auth.roles.some((role) =>
      normalizedRoles.includes(role.toUpperCase()),
    );

    if (!hasRequiredRole) {
      return next(
        new AppError(
          "You do not have permission to perform this action",
          403,
          "FORBIDDEN",
        ),
      );
    }

    next();
  };
}
