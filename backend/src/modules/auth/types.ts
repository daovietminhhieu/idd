export interface AuthContext {
  id: string;
  username: string;
  email: string | null;
  fullName: string;
  phone: string | null;
  roles: string[];
  permissions: string[];
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface LoginResult {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: AuthContext;
}
