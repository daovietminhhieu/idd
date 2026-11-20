import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";

import { env } from "../../config/env.js";
import { AppError } from "../errors/app-error.js";
import { getAuthContextById } from "../../modules/auth/service.js";

const JWT_ISSUER = "quanly-vatpham-api";
const JWT_AUDIENCE = "quanly-vatpham-client";

export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const authorization = req.headers.authorization;

    if (!authorization?.startsWith("Bearer ")) {
      throw new AppError(
        "Missing or invalid authorization header",
        401,
        "UNAUTHENTICATED",
      );
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      throw new AppError("Access token is required", 401, "UNAUTHENTICATED");
    }

    let decoded: string | jwt.JwtPayload;

    try {
      decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ["HS256"],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });
    } catch {
      throw new AppError(
        "Invalid or expired access token",
        401,
        "INVALID_TOKEN",
      );
    }

    if (typeof decoded === "string" || typeof decoded.sub !== "string") {
      throw new AppError("Invalid access token payload", 401, "INVALID_TOKEN");
    }

    const authContext = await getAuthContextById(decoded.sub);

    if (!authContext) {
      throw new AppError(
        "Account not found or inactive",
        401,
        "INVALID_ACCOUNT",
      );
    }

    req.auth = authContext;

    next();
  } catch (error) {
    next(error);
  }
};
