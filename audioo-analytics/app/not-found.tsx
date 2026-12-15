import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-zinc-950 px-4 text-center text-zinc-100">
      <h1 className="text-lg font-bold">Page not found</h1>
      <p className="mt-1 text-xs text-zinc-400">The requested route does not exist.</p>
      <Link
        href="/"
        className="mt-4 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950"
      >
        Back to Analytics
      </Link>
    </main>
  );
}
