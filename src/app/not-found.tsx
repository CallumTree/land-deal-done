import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-sm">
        <h1 className="wide text-2xl font-bold">There’s nothing here</h1>
        <p className="mt-2 mb-5 text-base text-ink-2">The address may have been mistyped, or the page has gone.</p>
        <Link href="/" className="font-medium text-blue underline underline-offset-4">
          Go to the front page
        </Link>
      </div>
    </main>
  );
}
