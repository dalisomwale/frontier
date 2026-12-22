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
// restarting): that is not "no internet", so it is tried again quietly before
// anyone sees a message. Reading (GET) can always be repeated. A send
// (POST...) carries its own id, and the server does the work once however
// often it arrives (server/middleware/once.js), so an order or payment can't
// go through twice. Sends are only repeated once the server has shown it can
// do that (ONCE on its answers).
const ONCE = "X-Frontier-Once";
let serverOnce = false;
const RETRY_AFTER_MS = [500, 1500, 3000, 5000];
// No new try after this long.
const GIVE_UP_MS = 60_000;
// How long one try waits. A send may be waiting for the payment company: the
// next try then picks up the same answer.
const READ_WAIT_MS = 20_000;
const SEND_WAIT_MS = 30_000;
const SEND_ONCE_WAIT_MS = 60_000;
// Photos on slow mobile data can take a few minutes.
const UPLOAD_WAIT_MS = 300_000;
// The server restarting (an update): the web server answers for it.
const RESTARTING = [502, 503, 504];
const NO_ANSWER = "We didn't get an answer from Frontier. Please try again.";
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const newId = () => `${Date.now().toString(36)}-${[1, 2, 3].map(() => Math.random().toString(36).slice(2, 12).padEnd(10, "0")).join("")}`;

// A send that got no answer at all, for when the person presses the button
// again: the same send keeps its id, so it still can't be done twice.
const UNANSWERED_MS = 5 * 60_000;
const unanswered = new Map<string, { what: string; id: string; at: number }>();

type Answer = { status: number; ok: boolean; text: string };
type Sent = Answer & { ours: boolean };
type Init = Omit<RequestInit, "headers"> & { headers: Record<string, string> };

// Photos and documents are added to a form by their address on the phone
// ({ uri, name, type }, see appendFile). Expo's fetch, which replaces the
// global one since SDK 52, can't send those: it fails on the phone before
// anything goes out (expo/src/winter/fetch/convertFormData.ts), which looked
// like "no answer". React Native's own XMLHttpRequest sends them, with the
// same sign-in cookies (both use the phone's shared cookie store).
function sendForm(url: string, init: Init, signal: AbortSignal): Promise<Sent> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const done = () => signal.removeEventListener("abort", abort);
    xhr.open(init.method || "POST", url);
    xhr.withCredentials = true;
    for (const [name, value] of Object.entries(init.headers)) xhr.setRequestHeader(name, value);
    xhr.onload = () => {
      done();
      resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, text: xhr.responseText || "", ours: Boolean(xhr.getResponseHeader(ONCE)) });
    };
    xhr.onerror = () => { done(); reject(new TypeError("Network request failed")); };
    xhr.onabort = () => { done(); reject(new Error("Aborted")); };
    xhr.ontimeout = () => { done(); reject(new Error("Timed out")); };
    if (signal.aborted) return xhr.abort();
    signal.addEventListener("abort", abort);
    xhr.send(init.body as any);
  });
}

async function send(url: string, init: Init, signal: AbortSignal, form: boolean): Promise<Sent> {
  if (form && Platform.OS !== "web") return sendForm(url, init, signal);
  const res = await fetch(url, { ...init, signal });
  // The connection can also drop halfway through the answer.
  const text = await res.text();
  return { status: res.status, ok: res.ok, text, ours: Boolean(res.headers.get(ONCE)) };
}

async function request(url: string, init: Init, opts: { signal?: AbortSignal; upload?: boolean; json?: boolean } = {}): Promise<Answer> {
  const reading = !init.method || init.method === "GET";
  const what = !reading && !opts.upload ? `${init.method} ${init.body || ""}` : "";
  let id = "";
  if (!reading) {
    const before = unanswered.get(url);
    unanswered.delete(url);
    id = what && before && before.what === what && Date.now() - before.at < UNANSWERED_MS ? before.id : newId();
  }
  const headers: Record<string, string> = id ? { ...init.headers, "X-Frontier-Request": id } : init.headers;
  const started = Date.now();
  for (let attempt = 0; ; attempt++) {
    const timer = new AbortController();
    const stop = () => timer.abort();
    opts.signal?.addEventListener("abort", stop);
    const t = setTimeout(stop, opts.upload ? UPLOAD_WAIT_MS : reading ? READ_WAIT_MS : serverOnce ? SEND_WAIT_MS : SEND_ONCE_WAIT_MS);
    const more = () => (reading || serverOnce) && attempt < RETRY_AFTER_MS.length && Date.now() - started < (opts.upload ? UPLOAD_WAIT_MS : GIVE_UP_MS);
    try {
      const res = await send(url, { ...init, headers }, timer.signal, init.body instanceof FormData);
      const { ours, text } = res;
      if (ours) serverOnce = true;
      const cut = opts.json && res.ok && text !== "" && !isJson(text);
      if (!cut && (ours || !RESTARTING.includes(res.status) || !more())) return { status: res.status, ok: res.ok, text };
      if (cut && !more()) throw new Error("not the server's answer");
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      if (__DEV__) console.warn(`No answer from ${init.method || "GET"} ${url}:`, e);
      if (!more()) {
        if (what) unanswered.set(url, { what, id, at: Date.now() });
        throw new ApiError(NO_ANSWER, 0);
      }
    } finally {
      clearTimeout(t);
      opts.signal?.removeEventListener("abort", stop);
    }
    await sleep(RETRY_AFTER_MS[attempt]);
  }
}

function isJson(text: string) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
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
  const res = await request(`${API_URL}${path}`, { method, headers, body, credentials: "include" }, { signal: opts.signal, upload: Boolean(opts.form), json: true });
  const json: any = isJson(res.text) ? JSON.parse(res.text) : null;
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

// A page of the website as text (terms, privacy...).
export async function page(path: string): Promise<string> {
  const res = await request(`${API_URL}${path}`, { headers: {} });
  if (!res.ok) throw new ApiError("We couldn't load this page.", res.status);
  return res.text;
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
