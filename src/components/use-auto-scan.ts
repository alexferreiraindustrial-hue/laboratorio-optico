"use client";
import { useCallback, useEffect, useRef } from "react";
import { looksScanned, SCAN_PAUSE_MS } from "@/lib/domain/scan-speed";

/** Registra o bipe assim que o leitor termina, sem precisar de Enter. Digitando à mão, continua valendo o Enter. */
export function useAutoScan(submit: (value: string) => void) {
  const latest = useRef(submit);
  const first = useRef(0);
  const size = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => { latest.current = submit; });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return useCallback((field: HTMLInputElement) => {
    const now = performance.now();
    const length = field.value.trim().length;
    // Campo recomeçado do zero ou texto apagado: a contagem de tempo recomeça.
    if (!size.current || length <= size.current) first.current = now;
    size.current = length;
    window.clearTimeout(timer.current);
    if (!length) return;
    timer.current = window.setTimeout(() => {
      // Se o leitor mandou Enter, o campo já foi registrado e está vazio.
      const value = field.value.trim();
      const scanned = value.length === length && looksScanned(length, first.current, now);
      if (!value) size.current = 0;
      if (scanned) { size.current = 0; latest.current(value); }
    }, SCAN_PAUSE_MS);
  }, []);
}
