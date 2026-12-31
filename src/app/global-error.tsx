"use client";

/** Last-resort screen if the root layout itself fails (styles may not be loaded, so it is self-contained). */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "flex", minHeight: "100vh", alignItems: "center", justifyContent: "center", margin: 0 }}>
        <div role="alert" style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 22, marginBottom: 8 }}>OneClick couldn&apos;t load</h1>
          <p style={{ color: "#666", marginBottom: 16 }}>Please try again in a moment.</p>
          <button onClick={() => reset()} style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #ccc", cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
