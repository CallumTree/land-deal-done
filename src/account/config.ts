/**
 * Where accounts live. Both values are public by design: the database itself
 * decides who can see what. Without them the app keeps sites in the browser
 * only, and says nothing about accounts.
 */
export const ACCOUNT_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const ACCOUNT_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const ACCOUNTS_ON = ACCOUNT_URL !== "" && ACCOUNT_KEY !== "";
