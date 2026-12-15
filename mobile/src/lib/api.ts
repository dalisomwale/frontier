// Talks to the Frontier server, the same API the website uses.
//
// Each account type has its own session cookie (scoped by path on the
// server) and its own request header; the phone keeps the cookies like a
// browser does, so a person can be signed in as a buyer and a seller at once.
import { Platform } from "react-native";

export type Role = "buyer" | "seller" | "transport" | "admin";

const PRODUCTION = "https://marketplace.frontierfc.co.zm";
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || PRODUCTION).replace(/\/+$/, "");

const HEADER: Record<Role, string> = {
  buyer: "X-Frontier-Buyer",
  seller: "X-Frontier-Seller",
  transport: "X-Frontier-Transport",
  admin: "X-Frontier-Admin",
};

export class ApiError extends Error {
  status: number;
  code?: string;
  errors: Record<string, string>;
  constructor(message: string, status: number, errors: Record<string, string> = {}, code?: string) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.code = code;
  }
}

type Options = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  // Multipart (photos, documents): a FormData body, sent as is.
  form?: boolean;
  signal?: AbortSignal;
};

export async function api<T = any>(role: Role | null, path: string, opts: Options = {}): Promise<{ data: T; message?: string; [k: string]: any }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (role) headers[HEADER[role]] = "1";
  let body: any;
  if (opts.body !== undefined) {
    if (opts.form) body = opts.body;
    else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
  }
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method || (body ? "POST" : "GET"),
      headers,
      body,
      credentials: "include",
      signal: opts.signal,
    });
  } catch {
    throw new ApiError("Can't reach Frontier. Check your internet connection and try again.", 0);
  }
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok || (json && json.success === false)) {
    throw new ApiError(
      (json && json.message) || (res.status === 429 ? "Too many tries. Please wait a few minutes." : "Something went wrong. Please try again."),
      res.status,
      (json && json.errors) || {},
      json && json.code,
    );
  }
  return json || { data: null };
}

// Uploaded photos are paths on the server.
export const fileUrl = (path?: string | null) => (!path ? undefined : /^https?:/.test(path) ? path : `${API_URL}${path}`);

// Adds a picked photo (or file) to a multipart form. Phones send it by its
// file address; the web build needs the bytes.
export async function appendFile(form: FormData, field: string, file: { uri: string; name?: string | null; mimeType?: string | null }) {
  const type = file.mimeType || "image/jpeg";
  const name = file.name || `photo-${Date.now()}.${type.split("/")[1] || "jpg"}`;
  if (Platform.OS === "web") {
    const blob = await (await fetch(file.uri)).blob();
    form.append(field, blob, name);
  } else {
    form.append(field, { uri: file.uri, name, type } as any);
  }
}
