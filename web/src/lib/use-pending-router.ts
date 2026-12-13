"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { leadsElsewhere, navStore } from "@/lib/navigation-pending";

type Options = {
  scroll?: boolean;
  /** this changes the list in view (a filter, the sort): its results are dimmed meanwhile */
  list?: boolean;
};

/**
 * useRouter whose push/replace also start the loading bar: a form that sends the visitor on (the price
 * range, the town, the head search) shows the same "loading" as a clicked link.
 */
export function usePendingRouter() {
  const router = useRouter();
  return useMemo(() => {
    const go =
      (method: "push" | "replace") =>
      (href: string, { list = false, ...options }: Options = {}) => {
        if (leadsElsewhere(href, window.location.href)) navStore.start(list ? "list" : "page");
        router[method](href, options);
      };
    return { ...router, push: go("push"), replace: go("replace") };
  }, [router]);
}
