"use client";

import { useEffect, useRef, useCallback } from "react";

type EventHandler = (data: Record<string, unknown>) => void;

export function useRealtime(onMessage: EventHandler) {
  const handlerRef = useRef(onMessage);
  useEffect(() => {
    handlerRef.current = onMessage;
  });

  const reconnect = useCallback(() => {
    let retryDelay = 1000;
    let es: EventSource | null = null;
    let disposed = false;

    function connect() {
      if (disposed) return;

      es = new EventSource("/api/notifications/stream");

      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          handlerRef.current(data);
        } catch {
          // ignore malformed events
        }
      };

      es.onopen = () => {
        retryDelay = 1000;
      };

      es.onerror = () => {
        es?.close();
        if (!disposed) {
          setTimeout(connect, retryDelay);
          retryDelay = Math.min(retryDelay * 2, 30_000);
        }
      };
    }

    connect();

    return () => {
      disposed = true;
      es?.close();
    };
  }, []);

  useEffect(() => {
    return reconnect();
  }, [reconnect]);
}
