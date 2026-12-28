"use client";

// The sites in an account, laid out like a drawing register: one ruled row
// each, with the red line, what it holds and when it last changed. Signed
// out, the same page is where you sign in.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { decodeHashToSiteState, type SiteState } from "@/lib/siteState";
import { handRoadPaths } from "@/lib/handRoads";
import { RoadsSvg } from "@/map/PlanSvg";
import { mapPalette } from "@/map/palette";
import { Button, IconButton, Note } from "@/ui/controls";
import { Dialog } from "@/ui/Dialog";
import { hectares, plural } from "@/ui/format";
import { Mark } from "@/ui/icons";
import { setTheme, useTheme } from "@/ui/theme";
import { when } from "@/ui/when";
import { useAccount } from "./client";
import { FREE_SITES, MONTHLY_PRICE } from "./plan";
import { SignIn } from "./SignIn";
import { deleteAccount, deleteSite, isPaid, listSites, signOut, type SavedSite } from "./sites";
import { clearSaved, readUnsaved } from "./thisBrowser";

const PRIMARY = "inline-flex h-10 items-center rounded-md bg-go px-4 font-medium text-on-go transition-colors hover:bg-go-deep pointer-coarse:h-11";

export function MySites() {
  const account = useAccount();
  const theme = useTheme();
  return (
    <>
      <header className="border-b border-rule bg-sheet">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2">
            <Mark className="size-7" />
            <span className="wide text-lg font-bold">Arnor</span>
          </Link>
          <IconButton icon={theme === "dark" ? "sun" : "moon"} label={theme === "dark" ? "Use light colours" : "Use dark colours"} onClick={() => setTheme(theme === "dark" ? "light" : "dark")} />
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-10 md:py-14">
        {account.status === "in" ? (
          <Register key={account.id} email={account.email} />
        ) : account.status === "loading" ? (
          <p className="working text-base text-ink-2">Opening your account</p>
        ) : (
          <div className="mx-auto max-w-md rounded-lg border border-ink/80 bg-sheet p-6 md:p-8">
            <h1 className="wide mb-2 text-3xl leading-tight font-bold tracking-[-0.01em]">Sign in</h1>
            {account.status === "off" ? (
              <p className="text-base text-ink-2">Accounts aren’t set up on this copy of Arnor. Sites are kept in this browser.</p>
            ) : (
              <SignIn why="Save a site here and open it again on any computer or phone." />
            )}
          </div>
        )}
      </main>
    </>
  );
}

const never = () => () => {};
/** Is there a site in this browser that was never saved? Read once the page is in the browser. */
function useUnsavedHere(): boolean {
  return useSyncExternalStore(never, () => readUnsaved() !== null, () => false);
}

function Register({ email }: { email: string }) {
  const router = useRouter();
  const unsavedHere = useUnsavedHere();
  const [sites, setSites] = useState<SavedSite[] | null>(null);
  const [paid, setPaid] = useState(true);
  const [trouble, setTrouble] = useState(false);
  const [asking, setAsking] = useState<null | "new" | "leave" | { remove: SavedSite }>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const look = useCallback(async () => {
    const [list, pays] = await Promise.all([listSites(), isPaid()]);
    if (list.ok) setSites(list.value);
    setTrouble(!list.ok);
    if (pays.ok) setPaid(pays.value);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void look();
  }, [look]);

  const close = () => {
    setAsking(null);
    setProblem(null);
  };
  const doing = async (work: () => Promise<{ ok: boolean }>, failed: string) => {
    setBusy(true);
    setProblem(null);
    const { ok } = await work();
    setBusy(false);
    if (ok) close();
    else setProblem(failed);
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="wide text-4xl leading-tight font-bold tracking-[-0.01em]">My sites</h1>
        {sites !== null && (
          <button type="button" className={PRIMARY} onClick={() => (unsavedHere ? setAsking("new") : router.push("/design?new"))}>
            New site
          </button>
        )}
      </div>

      {trouble && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Note kind="warn" role="alert">
            We can’t reach your account. Check your connection.
          </Note>
          <Button onClick={() => void look()}>Try again</Button>
        </div>
      )}
      {sites === null && !trouble && <p className="working mt-8 text-base text-ink-2">Getting your sites</p>}

      {sites !== null && (
        <ul className="mt-8 border-t border-ink">
          {unsavedHere && (
            <Row href="/design?unsaved" name={readUnsaved()?.name || "Untitled site"} site={readUnsaved()?.site ?? null} detail="Not saved. It’s only in this browser" />
          )}
          {sites.map((s) => (
            <Row
              key={s.id}
              href={`/design?site=${s.id}`}
              name={s.name || "Untitled site"}
              site={decodeHashToSiteState(s.state)}
              detail={`${plural(s.homes, "home")}, ${hectares(s.areaM2)} ha`}
              changed={when(s.updatedAt)}
              action={<IconButton icon="bin" label={`Delete ${s.name || "Untitled site"}`} onClick={() => setAsking({ remove: s })} />}
            />
          ))}
          {sites.length === 0 && !unsavedHere && <li className="border-b border-rule py-8 text-base text-ink-2">Nothing saved yet. Start a new site, then press Save.</li>}
        </ul>
      )}
      {sites !== null && !paid && (
        <p className="mt-4 max-w-xl text-ink-2">
          Free accounts keep {plural(FREE_SITES, "site")}. Keeping more will be £{MONTHLY_PRICE} a month, and that isn’t open yet.
        </p>
      )}

      <section className="mt-16 flex flex-wrap items-center gap-x-2 gap-y-3 border-t border-rule pt-5">
        <p className="mr-auto min-w-0 text-ink-2">
          Signed in as <span className="font-medium break-words text-ink">{email}</span>
        </p>
        <Button
          onClick={() => {
            clearSaved();
            void signOut();
          }}
        >
          Sign out
        </Button>
        <Button onClick={() => setAsking("leave")}>Delete my account</Button>
      </section>

      {asking === "new" && (
        <Dialog title="Start a new site?" onClose={close}>
          <p className="mb-5 text-base text-ink-2">The site you were last drawing isn’t saved. Starting a new one replaces it.</p>
          <div className="flex flex-wrap gap-2">
            <Button kind="primary" onClick={() => router.push("/design?unsaved")}>
              Go back to it
            </Button>
            <Button onClick={() => router.push("/design?new")}>Start a new site</Button>
          </div>
        </Dialog>
      )}
      {asking !== null && typeof asking === "object" && (
        <Dialog title={`Delete ${asking.remove.name || "this site"}?`} onClose={close}>
          <p className="mb-5 text-base text-ink-2">It goes for good. There’s no way to get it back.</p>
          <Sure
            busy={busy}
            problem={problem}
            keep="Keep it"
            go="Delete it"
            onKeep={close}
            onGo={() =>
              doing(async () => {
                const { id } = asking.remove;
                const done = await deleteSite(id);
                if (done.ok) {
                  clearSaved({ id, evenIfPending: true });
                  setSites((now) => now?.filter((s) => s.id !== id) ?? null);
                }
                return done;
              }, "It hasn’t been deleted. Check your connection and try again.")
            }
          />
        </Dialog>
      )}
      {asking === "leave" && (
        <Dialog title="Delete your account?" onClose={close}>
          <p className="mb-5 text-base text-ink-2">
            Your account and {sites && sites.length > 0 ? `the ${plural(sites.length, "site")} saved in it` : "everything saved in it"} go for good. There’s no way to get them back.
          </p>
          <Sure
            busy={busy}
            problem={problem}
            keep="Keep my account"
            go="Delete my account"
            onKeep={close}
            onGo={() =>
              doing(async () => {
                const done = await deleteAccount();
                if (done.ok) clearSaved({ evenIfPending: true });
                return done;
              }, "Your account hasn’t been deleted. Check your connection and try again.")
            }
          />
        </Dialog>
      )}
    </>
  );
}

function Row({ href, name, site, detail, changed, action }: { href: string; name: string; site: SiteState | null; detail: string; changed?: string; action?: ReactNode }) {
  const palette = mapPalette(useTheme());
  const roads = site?.entrance && site.roadEnd ? handRoadPaths({ entrance: site.entrance, end: site.roadEnd, bend: site.roadBend, sideRoads: site.sideRoads, second: site.secondEntrance }) : [];
  return (
    <li className="relative flex items-center gap-4 border-b border-rule py-4 md:gap-6">
      <span className="grid h-20 w-24 shrink-0 place-items-center rounded-md bg-sheet p-2 md:w-28">{site && site.boundary.length >= 3 && <RoadsSvg boundary={site.boundary} roads={roads} palette={palette} className="h-full w-full" />}</span>
      <span className="min-w-0 flex-1">
        {/* The whole row opens it; the bin sits above. */}
        <Link href={href} className="wide block text-lg leading-snug font-bold break-words after:absolute after:inset-0 hover:text-blue">
          {name}
        </Link>
        <span className="block text-ink-2">{detail}</span>
        {changed && <span className="block text-ink-2 md:hidden">{changed}</span>}
      </span>
      {changed && <span className="shrink-0 text-ink-2 max-md:hidden">{changed}</span>}
      {action && <span className="relative z-10">{action}</span>}
    </li>
  );
}

function Sure({ busy, problem, keep, go, onKeep, onGo }: { busy: boolean; problem: string | null; keep: string; go: string; onKeep: () => void; onGo: () => void }) {
  return (
    <>
      {problem && (
        <div className="mb-4">
          <Note kind="fail" role="alert">
            {problem}
          </Note>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" onClick={onKeep}>
          {keep}
        </Button>
        <Button disabled={busy} onClick={onGo}>
          {busy ? "Deleting" : go}
        </Button>
      </div>
    </>
  );
}
