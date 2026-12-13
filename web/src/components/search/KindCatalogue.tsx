import { CrawlLink as Link } from "@/components/CrawlLink";

import { iconByName } from "@/lib/category-icons";
import type { KindTilesModel } from "@/lib/kind-tiles";
import { toggleMark } from "@/lib/navigation-pending";

import { KindDetails, KindGroupShown, KindShown } from "./KindSearch";

/** Every kind of the page under its family, folded under "All categories (36)", each with its count and,
 * where the client gave one, its photo in place of the icon. */
export function KindCatalogue({
  catalogue,
  summary,
}: {
  catalogue: NonNullable<KindTilesModel["catalogue"]>;
  summary: string;
}) {
  return (
    <KindDetails className="kind-catalogue" summary={summary}>
      <div className="kind-catalogue__groups">
        {catalogue.groups.map((group) => (
          <KindGroupShown
            key={group.key}
            kindKeys={group.kinds.map((k) => k.key)}
          >
            <section className="kind-catalogue__group">
              {group.title && <h3>{group.title}</h3>}
              <ul>
                {group.kinds.map((kind) => {
                  const Icon = iconByName(kind.icon);
                  return (
                    <KindShown key={kind.key} kindKey={kind.key}>
                      <li
                        className={
                          kind.inside ? "kind-catalogue__inside" : undefined
                        }
                      >
                        <Link
                          href={kind.href}
                          // a choice of the list, as a tile: the page stays where it is
                          scroll={false}
                          className={
                            kind.on
                              ? "kind-catalogue__link kind-catalogue__link--on"
                              : "kind-catalogue__link"
                          }
                          {...toggleMark(kind.choice)}
                        >
                          {kind.photo ? (
                            <img
                              src={kind.photo}
                              alt=""
                              width={72}
                              height={48}
                              loading="lazy"
                              className="kind-catalogue__photo"
                            />
                          ) : (
                            <Icon size={18} strokeWidth={1.8} aria-hidden />
                          )}
                          <span>{kind.name}</span>
                          <small>{kind.count}</small>
                        </Link>
                      </li>
                    </KindShown>
                  );
                })}
              </ul>
            </section>
          </KindGroupShown>
        ))}
      </div>
    </KindDetails>
  );
}
