"use client";

import { useEffect } from "react";
import { captureException } from "@/lib/error-tracking";

export function useErrorReport(error: Error & { digest?: string }, route?: string) {
  useEffect(() => {
    captureException(error, { route, digest: error.digest });
  }, [error, route]);
}
