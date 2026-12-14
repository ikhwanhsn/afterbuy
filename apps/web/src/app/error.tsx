"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="space-y-4 py-16">
      <h1 className="text-2xl font-bold">This page could not load its data</h1>
      <p className="text-muted">The database or a data source did not answer. Your wallet and tokens are not affected.</p>
      <button className="btn btn-primary" onClick={reset}>Try again</button>
    </div>
  );
}
