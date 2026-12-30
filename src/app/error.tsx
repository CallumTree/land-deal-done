"use client";

import { useEffect } from "react";
import { Button } from "@/ui/controls";

export default function Broken({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-sm">
        <h1 className="wide text-2xl font-bold">Something broke on our side</h1>
        <p className="mt-2 mb-5 text-base text-ink-2">Your site is saved in this browser. Try again and it should come back as you left it.</p>
        <Button kind="primary" onClick={retry}>
          Try again
        </Button>
      </div>
    </main>
  );
}
