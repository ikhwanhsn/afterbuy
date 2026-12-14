import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-5 py-24">
      <h1 className="display text-4xl md:text-5xl">Not found</h1>
      <Link className="btn btn-ghost" href="/">Back home</Link>
    </div>
  );
}
