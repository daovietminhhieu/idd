import type { AuthContext } from "../modules/auth/types.js";

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
  }
}
