import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { prisma } from "../../config/database.js";
import { env } from "../../config/env.js";
import { AppError } from "../../core/errors/app-error.js";

import type { AuthContext, LoginInput, LoginResult } from "./types.js";

const JWT_ISSUER = "quanly-vatpham-api";
const JWT_AUDIENCE = "quanly-vatpham-client";

async function findUserWithAccessByUsername(username: string) {
  return prisma.user.findUnique({
    where: { username },
    include: {
      roles: {
        include: {
          role: {
            include: {
              permissions: {
                include: {
                  permission: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

async function findUserWithAccessById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    include: {
      roles: {
        include: {
          role: {
            include: {
              permissions: {
                include: {
                  permission: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

function buildAuthContext(
  user: NonNullable<Awaited<ReturnType<typeof findUserWithAccessById>>>,
): AuthContext {
  const activeUserRoles = user.roles.filter(({ role }) => role.isActive);

  const roles = activeUserRoles.map(({ role }) => role.code);

  const permissions = [
    ...new Set(
      activeUserRoles.flatMap(({ role }) =>
        role.permissions.map(({ permission }) => permission.code),
      ),
    ),
  ];

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    roles,
    permissions,
  };
}

export async function login(input: LoginInput): Promise<LoginResult> {
  const user = await findUserWithAccessByUsername(input.username);

  if (!user) {
    throw new AppError(
      "Invalid username or password",
      401,
      "INVALID_CREDENTIALS",
    );
  }

  const passwordMatches = await bcrypt.compare(
    input.password,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new AppError(
      "Invalid username or password",
      401,
      "INVALID_CREDENTIALS",
    );
  }

  if (user.status !== "ACTIVE") {
    throw new AppError(
      "Your account is inactive or locked",
      403,
      "ACCOUNT_DISABLED",
    );
  }

  const authContext = buildAuthContext(user);

  const accessToken = jwt.sign({}, env.JWT_SECRET, {
    algorithm: "HS256",
    subject: user.id,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: env.JWT_ACCESS_TOKEN_TTL_SECONDS,
  });

  return {
    accessToken,
    tokenType: "Bearer",
    expiresIn: env.JWT_ACCESS_TOKEN_TTL_SECONDS,
    user: authContext,
  };
}

export async function getAuthContextById(
  userId: string,
): Promise<AuthContext | null> {
  const user = await findUserWithAccessById(userId);

  if (!user || user.status !== "ACTIVE") {
    return null;
  }

  return buildAuthContext(user);
}
