"use client";

// Sign in by email: a link to press, or a code to type if the email is on
// another device. No password to make up, forget or leak. The first time
// also makes the account.

import { useEffect, useId, useState, type FormEvent } from "react";
import { Button, Note } from "@/ui/controls";
import { linkFailed, server, watchAccount } from "./client";

/** The server won't send another any sooner. */
const WAIT_S = 60;

const PROBLEMS: Record<string, string> = {
  over_email_send_rate_limit: "Too many sign-in emails have been asked for. Wait a few minutes and try again.",
  over_request_rate_limit: "Too many tries. Wait a few minutes and try again.",
  email_address_not_authorized: "Arnor is private for now and can’t email that address yet.",
  email_address_invalid: "That doesn’t look like an email address that can get mail. Check it and try again.",
  validation_failed: "That doesn’t look like an email address. Check it and try again.",
  otp_expired: "That code is wrong or has run out. Check it, or send a new one.",
};
const problem = (error: { code?: string } | null) => (error ? (PROBLEMS[error.code ?? ""] ?? "Sign-in didn’t go through. Check your connection and try again.") : null);

/** `why` says what signing in gets them, until the email is on its way. */
export function SignIn({ why }: { why: string }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(linkFailed ? "That link has run out or has already been used. Send yourself a new one." : null);
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const run = async (ask: () => Promise<{ error: { code?: string } | null }>, then?: () => void) => {
    setBusy(true);
    setWrong(null);
    const { error } = await ask().catch(() => ({ error: {} }));
    setBusy(false);
    setWrong(problem(error));
    if (!error) then?.();
  };
  const send = () =>
    run(
      async () => {
        // Watching first means pressing the link in another tab signs this one in too.
        await watchAccount();
        const { auth } = await server();
        return auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/sites` } });
      },
      () => {
        setSent(true);
        setWait(WAIT_S);
      }
    );
  const check = () => run(async () => (await server()).auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ""), type: "email" }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) void (sent ? check() : send());
  };

  return (
    <form onSubmit={submit}>
      {sent ? (
        <>
          <p className="mb-4 text-base text-ink-2">
            We’ve emailed <strong className="font-semibold break-words text-ink">{email.trim()}</strong>. Press the link in it, or type the code from it here.
          </p>
          <Field key="code" label="Code" value={code} onChange={setCode} inputMode="numeric" autoComplete="one-time-code" maxLength={12} autoFocus />
        </>
      ) : (
        <>
          <p className="mb-5 text-base text-ink-2">{why}</p>
          <Field key="email" label="Email" value={email} onChange={setEmail} type="email" autoComplete="email" required maxLength={254} autoFocus />
        </>
      )}
      {wrong && (
        <div className="mt-3">
          <Note kind="fail" role="alert">
            {wrong}
          </Note>
        </div>
      )}
      <Button type="submit" kind="primary" className="mt-4 w-full" disabled={busy || (sent ? code.trim().length < 6 : email.trim() === "")}>
        {sent ? (busy ? "Checking" : "Sign in") : busy ? "Sending" : "Email me a sign-in link"}
      </Button>
      {sent ? (
        <div className="mt-2 -mb-2 flex flex-wrap justify-between gap-x-4">
          <Button kind="quiet" className="-ml-3" disabled={busy || wait > 0} onClick={send}>
            {wait > 0 ? `Send another in ${wait}s` : "Send another"}
          </Button>
          <Button
            kind="quiet"
            className="-mr-3"
            onClick={() => {
              setSent(false);
              setCode("");
              setWrong(null);
            }}
          >
            Change email
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-ink-2">No password needed. If you’re new, this makes your account.</p>
      )}
    </form>
  );
}

function Field({ label, onChange, ...rest }: { label: string; onChange: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      <input
        id={id}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-md border border-edge bg-sheet px-3 text-base outline-none focus:border-blue focus:outline-2 focus:-outline-offset-1 focus:outline-blue"
        {...rest}
      />
    </>
  );
}
