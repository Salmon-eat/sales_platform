import Link from "@/components/SiteLink";

import { adminT } from "@/lib/admin-locale";

type Props = {
  page: number;
  pages: number;
  /** the address of another page of the same list, with the list's filters kept */
  link: (page: number) => string;
};

/** "Previous · page 2 of 5 · next" under an admin list; nothing when everything fits on one page. */
export async function AdminPager({ page, pages, link }: Props) {
  if (pages <= 1) return null;
  const tc = await adminT("common");
  return (
    <nav className="admin-pagination">
      {page > 1 ? <Link href={link(page - 1)}>{tc("prev")}</Link> : <span />}
      <span className="muted">{tc("pageOf", { page, pages })}</span>
      {page < pages ? <Link href={link(page + 1)}>{tc("next")}</Link> : <span />}
    </nav>
  );
}
