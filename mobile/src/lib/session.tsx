// Who is signed in, as what. One sign-in screen serves buyers, sellers and
// transporters (as the design asks): the phone number and password are
// tried against each account type, and every one that matches is signed in;
// then a company's driver (phone and code). The Frontier team signs in with
// email on its own screen.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, Role } from "./api";
import { load, save } from "./storage";

export type Accounts = Partial<Record<Role, any>>;

type Ctx = {
  ready: boolean;
  accounts: Accounts;
  active: Role;
  setActive: (r: Role) => void;
  // only: the account type chosen on the sign-in screen (else every type is tried).
  signIn: (login: string, password: string, only?: Role) => Promise<Role[]>;
  signInAdmin: (email: string, password: string) => Promise<void>;
  signOut: (role?: Role) => Promise<void>;
  refresh: (role: Role) => Promise<any>;
  setAccount: (role: Role, data: any) => void;
};

const SessionContext = createContext<Ctx | null>(null);

const ME: Record<Role, string> = {
  buyer: "/api/buyer/auth/me",
  seller: "/api/seller/auth/me",
  transport: "/api/transport/auth/me",
  admin: "/api/admin/auth/me",
};
const LOGOUT: Record<Role, string> = {
  buyer: "/api/buyer/auth/logout",
  seller: "/api/seller/auth/logout",
  transport: "/api/transport/auth/logout",
  admin: "/api/admin/auth/logout",
};

// Longest the splash screen waits for the server.
const START_WAIT_MS = 6000;

const looksLikePhone = (s: string) => /^[+\d][\d\s-]{6,}$/.test(s.trim()) && !s.includes("@");

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [accounts, setAccounts] = useState<Accounts>({});
  const [active, setActiveState] = useState<Role>("buyer");

  const setActive = useCallback((r: Role) => {
    setActiveState(r);
    save("active", r);
  }, []);

  const refresh = useCallback(async (role: Role) => {
    try {
      const { data } = await api(role, ME[role]);
      setAccounts((a) => ({ ...a, [role]: data }));
      return data;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setAccounts((a) => ({ ...a, [role]: undefined }));
      return null;
    }
  }, []);

  const setAccount = useCallback((role: Role, data: any) => setAccounts((a) => ({ ...a, [role]: data })), []);

  // On start: which sessions the phone still has. On a slow connection the
  // app opens after a few seconds anyway, and accounts appear as they answer.
  useEffect(() => {
    const roles: Role[] = ["buyer", "seller", "transport", "admin"];
    const found: Accounts = {};
    const checks = roles.map((r) =>
      api(r, ME[r]).then(({ data }) => {
        found[r] = data;
        setAccounts((a) => (a[r] ? a : { ...a, [r]: data }));
      }).catch(() => null),
    );
    const limit = new Promise((done) => setTimeout(done, START_WAIT_MS));
    (async () => {
      const last = await load<Role | null>("active", null);
      await Promise.race([Promise.all(checks), limit]);
      if (last && found[last]) setActiveState(last);
      else setActiveState((["admin", "transport", "seller"] as Role[]).find((r) => found[r]) || "buyer");
      setReady(true);
    })();
  }, []);

  const signIn = useCallback(async (login: string, password: string, only?: Role) => {
    const phone = login.trim();
    if (!phone || !password) throw new ApiError("Enter your phone number and your password.", 422, {
      ...(phone ? {} : { login: "Enter your phone number." }),
      ...(password ? {} : { password: "Enter your password." }),
    });
    if (!looksLikePhone(phone)) throw new ApiError("Enter your phone number, e.g. 0977 123 456.", 422, { login: "Enter your phone number, e.g. 0977 123 456." });
    const signedIn: Role[] = [];
    let blocked: ApiError | null = null;
    // The phone number and password are tried against each account type;
    // every one that matches is signed in.
    const tries = ([
      ["buyer", "/api/buyer/auth/login"],
      ["seller", "/api/seller/auth/login"],
      ["transport", "/api/transport/auth/login"],
    ] as [Role, string][]).filter(([role]) => !only || role === only);
    for (const [role, path] of tries) {
      try {
        const { data } = await api(role, path, { body: { phone, password, remember: true } });
        signedIn.push(role);
        // Some logins answer with the account; others need a second look.
        if (data && data.id) setAccounts((a) => ({ ...a, [role]: data }));
        else await refresh(role);
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        if (e.status === 0 || e.status === 429) throw e;
        if (e.status === 403) blocked = e; // suspended, or waiting for approval
      }
    }
    // A company's driver: phone number and the code (or password) they were given.
    if (!signedIn.length && !blocked && (!only || only === "transport")) {
      try {
        const { data } = await api("transport", "/api/transport/auth/driver-login", { body: { phone, password, remember: true } });
        setAccounts((a) => ({ ...a, transport: data }));
        signedIn.push("transport");
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        if (e.status === 0 || e.status === 429) throw e;
        if (e.status === 403 || /sign-in code yet/.test(e.message)) blocked = e;
      }
    }
    if (!signedIn.length) {
      if (blocked) throw blocked;
      const wrong = only ? "Incorrect phone number or password. Check you chose the right account (Customer, Seller or Driver)." : "Incorrect phone number or password.";
      throw new ApiError(wrong, 401, { password: wrong });
    }
    // Open the account they most likely came for: selling or transport
    // before buying (a seller is often also a buyer).
    const first = (["transport", "seller", "buyer"] as Role[]).find((r) => signedIn.includes(r)) || "buyer";
    setActive(first);
    return signedIn;
  }, [refresh, setActive]);

  const signInAdmin = useCallback(async (email: string, password: string) => {
    const { data } = await api("admin", "/api/admin/auth/login", { body: { email: email.trim(), password } });
    setAccounts((a) => ({ ...a, admin: data }));
    setActive("admin");
  }, [setActive]);

  const signOut = useCallback(async (role?: Role) => {
    const roles = role ? [role] : (Object.keys(accounts) as Role[]).filter((r) => accounts[r]);
    await Promise.all(roles.map((r) => api(r, LOGOUT[r], { method: "POST" }).catch(() => null)));
    const next = { ...accounts };
    roles.forEach((r) => delete next[r]);
    setAccounts(next);
    const still = (["admin", "transport", "seller", "buyer"] as Role[]).find((r) => next[r]);
    setActive(still || "buyer");
  }, [accounts, setActive]);

  const value = useMemo(
    () => ({ ready, accounts, active, setActive, signIn, signInAdmin, signOut, refresh, setAccount }),
    [ready, accounts, active, setActive, signIn, signInAdmin, signOut, refresh, setAccount],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
