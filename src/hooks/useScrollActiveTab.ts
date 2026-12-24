import { useEffect, useRef } from "react";

/** Faixa de abas rolável (celular): traz o item atual para dentro da área visível,
 * rolando só a faixa — nunca a página. */
export function useScrollActiveTab<T extends HTMLElement>(activeKey: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const strip = ref.current;
    const active = strip?.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
    if (!strip || !active) return;
    const box = strip.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    if (item.left < box.left || item.right > box.right) strip.scrollLeft += item.left - box.left - 8;
  }, [activeKey]);
  return ref;
}
