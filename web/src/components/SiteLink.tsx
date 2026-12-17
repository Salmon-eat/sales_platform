"use client";

import NextLink from "next/link";
import { useState } from "react";
import type { ComponentProps } from "react";

type Props = ComponentProps<typeof NextLink>;

/**
 * The site's link. Next prefetches every link that scrolls into view, and our pages render on the
 * server for each prefetch: a list page with its category tiles made 30–40 of them per visit, so two
 * people browsing looked like eighty to the server and tripped the per-address limit at the edge
 * (403). Here a page is fetched ahead only once the pointer rests on its link or a finger touches it
 * (the "prefetch on hover" pattern from Next's docs), which still leaves time before the click.
 * A link that sets `prefetch` itself keeps its choice.
 */
export default function SiteLink({
  prefetch,
  onMouseEnter,
  onTouchStart,
  ...props
}: Props) {
  const [wanted, setWanted] = useState(false);
  if (prefetch !== undefined) {
    return (
      <NextLink
        prefetch={prefetch}
        onMouseEnter={onMouseEnter}
        onTouchStart={onTouchStart}
        {...props}
      />
    );
  }
  return (
    <NextLink
      {...props}
      prefetch={wanted ? null : false}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        setWanted(true);
      }}
      onTouchStart={(event) => {
        onTouchStart?.(event);
        setWanted(true);
      }}
    />
  );
}
