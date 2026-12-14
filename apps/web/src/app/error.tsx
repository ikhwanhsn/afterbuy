"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="max-w-2xl space-y-5 py-24">
      <h1 className="display text-4xl md:text-5xl">This page could not load its data</h1>
      <p className="lede">The database or a data source did not answer. Your wallet and tokens are not affected.</p>
      <button className="btn btn-primary" onClick={reset}>Try again</button>
    </div>
  );
}
