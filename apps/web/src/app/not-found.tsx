import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-3 py-16 text-center">
      <h1 className="text-2xl font-bold">Not found</h1>
      <Link className="underline" href="/">Back home</Link>
    </div>
  );
}
