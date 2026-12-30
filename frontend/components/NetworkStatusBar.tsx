"use client";

import { useEffect, useState } from "react";

export default function NetworkStatusBar() {
  const [isOnline, setIsOnline] = useState<boolean | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      try {
        navigator.serviceWorker
          .register("/sw.js")
          .catch((error: unknown) =>
            console.error("Falha ao registrar o Service Worker.", error),
          );
      } catch (error: unknown) {
        console.error("Falha ao registrar o Service Worker.", error);
      }
    }

    const updateOnlineStatus = () => setIsOnline(navigator.onLine);
    const statusTimeout = window.setTimeout(updateOnlineStatus, 0);
    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);

    return () => {
      window.clearTimeout(statusTimeout);
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
    };
  }, []);

  if (isOnline === null) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`w-full border-b px-3 py-2 text-center text-xs font-semibold tracking-wide ${
        isOnline
          ? "border-agro-blue-700 bg-agro-blue-900 text-agro-lime"
            : "border-agro-orange bg-agro-orange text-agro-blue-950"
      }`}
    >
      {isOnline
        ? "● CONECTADO — PRONTO PARA SINCRONIZAR EM NUVEM"
        : "▲ MODO OFFLINE — INFERÊNCIA IA E FILA LOCAL ATIVAS"}
    </div>
  );
}
