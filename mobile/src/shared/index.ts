// Typed access to the rules shared with the server and website.
/* eslint-disable @typescript-eslint/no-require-imports */
const passwordRules: { MIN: number; MAX: number; problem: (pw: string, ctx?: { email?: string; phone?: string }) => string } = require("./password-rules.js");
const zambia: {
  DISTRICTS: Record<string, string[]>;
  list: (province: string) => string[];
  match: (province: string, district: string) => string | null;
  provinceOf: (district: string) => string | null;
} = require("./zambia-districts.js");

export const PROVINCES = Object.keys(zambia.DISTRICTS);
export { passwordRules, zambia };
