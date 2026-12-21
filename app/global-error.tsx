"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled global error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col items-center justify-center px-6 py-16 text-center bg-white text-neutral-900">
        <h1 className="text-2xl font-semibold mb-2">Something went wrong</h1>
        <p className="text-sm text-neutral-600 max-w-md mb-6">
          An unexpected error occurred. Please reload or try again.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="px-4 py-2 rounded-md bg-neutral-900 text-white text-sm font-medium hover:bg-neutral-800 transition cursor-pointer"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
