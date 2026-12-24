"use client";

// The save button in the top bar, and the questions saving can raise.

import Link from "next/link";
import { FREE_SITES, MONTHLY_PRICE } from "@/account/plan";
import { SignIn } from "@/account/SignIn";
import { Button, VerdictMark } from "@/ui/controls";
import { Dialog } from "@/ui/Dialog";
import { plural } from "@/ui/format";
import type { Saving } from "./useSaving";

export function SaveButton({ saving }: { saving: Saving }) {
  const quiet = "px-2 whitespace-nowrap text-ink-2";
  switch (saving.state) {
    case "off":
    case "opening":
      return null;
    case "unsaved":
      return <Button onClick={saving.save}>{saving.failed ? "Try saving again" : "Save"}</Button>;
    case "saving":
      return (
        <span role="status" className={`${quiet} working`}>
          Saving
        </span>
      );
    case "saved":
      return (
        <span role="status" className={quiet}>
          Saved
        </span>
      );
    case "waiting":
      return (
        <span role="status" title="We can’t reach your account. Your changes are kept in this browser and we’ll keep trying." className={`${quiet} flex items-center gap-1.5`}>
          <VerdictMark verdict="warn" /> Not saved yet
        </span>
      );
    case "signed-out":
      return <Button onClick={saving.signIn}>Sign in to save</Button>;
    case "clash":
      return (
        <Button onClick={() => saving.ask("clash")}>
          <VerdictMark verdict="warn" /> Not saved
        </Button>
      );
  }
}

export function SaveDialogs({ saving, opening }: { saving: Saving; opening: boolean }) {
  const close = saving.stopAsking;
  switch (saving.asking) {
    case null:
      return null;
    case "sign-in":
      return (
        <Dialog title={opening ? "Sign in to open this site" : "Sign in to save this site"} onClose={close}>
          <SignIn why={opening ? "It’s saved in an account." : `Open it again on any computer or phone. ${FREE_SITES === 1 ? "One saved site is" : `${FREE_SITES} saved sites are`} free.`} />
        </Dialog>
      );
    case "limit":
      return (
        <Dialog title="You’ve already got a saved site" onClose={close}>
          <p className="text-base text-ink-2">
            Free accounts keep {plural(FREE_SITES, "site")}. Keeping more will be £{MONTHLY_PRICE} a month, and that isn’t open yet.
          </p>
          <p className="mt-3 mb-5 text-base text-ink-2">This one is safe in this browser for now. To put it in your account, delete the saved one first.</p>
          <Link href="/sites" className="inline-flex min-h-9 items-center rounded-md bg-blue px-3 font-medium text-on-blue hover:bg-blue-deep pointer-coarse:min-h-11">
            Go to my sites
          </Link>
        </Dialog>
      );
    case "clash":
      return (
        <Dialog title="This site was also changed somewhere else" onClose={close}>
          <p className="mb-5 text-base text-ink-2">Another tab or device saved a different version. You can only keep one.</p>
          <div className="flex flex-wrap gap-2">
            <Button kind="primary" onClick={saving.openTheirs}>
              Open the other version
            </Button>
            <Button onClick={saving.keepMine}>Keep what’s on screen</Button>
          </div>
        </Dialog>
      );
    case "missing":
      return (
        <Dialog title="That site isn’t in your account" onClose={close}>
          <p className="mb-5 text-base text-ink-2">It may have been deleted, or saved with a different email.</p>
          <Link href="/sites" className="inline-flex min-h-9 items-center rounded-md bg-blue px-3 font-medium text-on-blue hover:bg-blue-deep pointer-coarse:min-h-11">
            Go to my sites
          </Link>
        </Dialog>
      );
    case "unreadable":
      return (
        <Dialog title="This site won’t open" onClose={close}>
          <p className="mb-5 text-base text-ink-2">It was saved by a newer version of Arnor. Reload the page to get that version. Nothing has been lost.</p>
          <Button kind="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </Dialog>
      );
  }
}
