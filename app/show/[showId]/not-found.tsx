import Link from 'next/link';

export default function ShowNotFound() {
  return (
    <div className="py-12 text-center">
      <h1 className="text-xl font-semibold">This show isn't available</h1>
      <p className="mt-2 text-slate-600">It may have been removed, or the link is incorrect.</p>
      <Link href="/" className="mt-4 inline-block underline underline-offset-4">
        See all shows
      </Link>
    </div>
  );
}
