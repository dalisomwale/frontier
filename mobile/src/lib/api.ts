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
// Answers from the web server in front of Frontier's app, which have no message.
const PLAIN: Record<number, string> = {
  413: "Your photos or documents are too large to send. Please use fewer or smaller files.",
  429: "Too many tries. Please wait a few minutes.",
  502: "Frontier is restarting. Please try again in a minute.",
  503: "Frontier is restarting. Please try again in a minute.",
  504: "Frontier is taking too long to answer. Please try again in a minute.",
};
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const newId = () => `${Date.now().toString(36)}-${[1, 2, 3].map(() => Math.random().toString(36).slice(2, 12).padEnd(10, "0")).join("")}`;

// A send that got no answer at all, for when the person presses the button
// again: the same send keeps its id, so it still can't be done twice.
const UNANSWERED_MS = 5 * 60_000;
const unanswered = new Map<string, { what: string; id: string; at: number }>();

type Answer = { status: number; ok: boolean; text: string };
type Init = Omit<RequestInit, "headers"> & { headers: Record<string, string> };
type Raw = Answer & { ours: boolean };

// Photos and documents go with XMLHttpRequest, never fetch: the app's fetch is
// Expo's own (expo/fetch), which can't send a file given by its address
// ({ uri, name, type }): it fails before anything leaves the phone, which
// looked like "no answer from Frontier" on every form with a photo.
// XMLHttpRequest reads the file from the phone itself and shares the same
// cookies.
function upload(url: string, method: string, headers: Record<string, string>, body: any, signal: AbortSignal): Promise<Raw> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const stop = () => xhr.abort();
    const failed = () => { signal.removeEventListener("abort", stop); reject(new Error("The upload didn't get through.")); };
    xhr.open(method, url);
    xhr.withCredentials = true;
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.onload = () => {
      signal.removeEventListener("abort", stop);
      resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, text: xhr.responseText || "", ours: Boolean(xhr.getResponseHeader(ONCE)) });
    };
    xhr.onerror = failed;
    xhr.onabort = failed;
    xhr.ontimeout = failed;
    if (signal.aborted) return failed();
    signal.addEventListener("abort", stop);
    xhr.send(body);
  });
}

async function send(url: string, init: Init, headers: Record<string, string>, signal: AbortSignal, form?: boolean): Promise<Raw> {
  if (form) return upload(url, init.method || "POST", headers, init.body, signal);
  const res = await fetch(url, { ...init, headers, signal });
  // The connection can also drop halfway through the answer.
  return { status: res.status, ok: res.ok, ours: Boolean(res.headers.get(ONCE)), text: await res.text() };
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
      const res = await send(url, init, headers, timer.signal, opts.upload);
      const { ours, text } = res;
      if (ours) serverOnce = true;
      const cut = opts.json && res.ok && text !== "" && !isJson(text);
      if (!cut && (ours || !RESTARTING.includes(res.status) || !more())) return { status: res.status, ok: res.ok, text };
      if (cut && !more()) throw new Error("not the server's answer");
    } catch (e) {
      if (opts.signal?.aborted) throw e;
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
      (json && json.message) || PLAIN[res.status] || "Something went wrong. Please try again.",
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
