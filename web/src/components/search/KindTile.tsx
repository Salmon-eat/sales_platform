import { CrawlLink as Link } from "@/components/CrawlLink";

import { iconByName } from "@/lib/category-icons";
import type { Tile } from "@/lib/kind-tiles";
import { toggleMark } from "@/lib/navigation-pending";

/** One tile of a row of kinds: its photo or icon, its name and, when counted, how many offers it has. */
export function KindTile({ tile, countLabel }: { tile: Tile; countLabel?: (count: number) => string }) {
  const Icon = iconByName(tile.icon);
  return (
    <Link
      href={tile.href}
      scroll={false}
      rel={tile.nofollow ? "nofollow" : undefined}
      className={["kind-tile", tile.photo && "kind-tile--photo", tile.on && "kind-tile--on"].filter(Boolean).join(" ")}
      aria-current={tile.on ? "page" : undefined}
      {...(tile.choice ? toggleMark(tile.choice) : {})}
    >
      {tile.photo && <img src={tile.photo} alt="" width={240} height={160} loading="lazy" className="kind-tile__photo" />}
      {/* on a photo the icon sits small before the name, as in the client's mock-up */}
      <Icon size={tile.photo ? 16 : 24} strokeWidth={1.8} aria-hidden />
      <span>{tile.label}</span>
      {tile.count !== undefined && countLabel && <small className="kind-tile__count">{countLabel(tile.count)}</small>}
    </Link>
  );
}
