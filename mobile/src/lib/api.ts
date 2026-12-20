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

// Phone networks drop a connection now and then (a reused connection the
// network has closed, a switch between Wi-Fi and data, the server
// restarting): one failure is not "no internet". Reading (GET) is tried up
// to three times before giving up. A send (POST...) is not repeated, so an
// order or payment can't go through twice. A request that hangs is given up
// after a while instead of spinning forever.
const WAIT_MS = 20_000;
// Photos on slow mobile data can take a few minutes.
const UPLOAD_WAIT_MS = 300_000;
const RETRY_AFTER_MS = [700, 2000];
// The server restarting (an update): the web server answers for it.
const RESTARTING = [502, 503, 504];
const OFFLINE = "Couldn't connect to Frontier. Please try again.";
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function send(url: string, init: RequestInit, signal: AbortSignal | undefined, upload: boolean): Promise<Response> {
  const reading = !init.method || init.method === "GET";
  for (let attempt = 0; ; attempt++) {
    const more = reading && attempt < RETRY_AFTER_MS.length;
    const timer = new AbortController();
    const stop = () => timer.abort();
    signal?.addEventListener("abort", stop);
    const t = setTimeout(stop, upload ? UPLOAD_WAIT_MS : WAIT_MS);
    try {
      const res = await fetch(url, { ...init, signal: timer.signal });
      if (!more || !RESTARTING.includes(res.status)) return res;
    } catch (e) {
      if (signal?.aborted) throw e;
      if (!more) throw new ApiError(OFFLINE, 0);
    } finally {
      clearTimeout(t);
      signal?.removeEventListener("abort", stop);
    }
    await sleep(RETRY_AFTER_MS[attempt]);
  }
}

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
  const method = opts.method || (body ? "POST" : "GET");
  const res = await send(`${API_URL}${path}`, { method, headers, body, credentials: "include" }, opts.signal, Boolean(opts.form));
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
