import Link from "@/components/SiteLink";
import type { ComponentProps } from "react";

import { crawlLinkProps } from "@/lib/crawl";

type Props = Omit<ComponentProps<typeof Link>, "href"> & { href: string };

/** A link that crawlers skip when it leads to a filtered list or a sign-in with a way back (see lib/crawl). */
export function CrawlLink({ href, rel, prefetch, ...rest }: Props) {
  const props = crawlLinkProps(href, rel);
  return <Link href={href} {...rest} {...props} prefetch={props.prefetch ?? prefetch} />;
}
