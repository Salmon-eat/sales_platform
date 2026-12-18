import { ArrowRight, BriefcaseBusiness, FileText, Mail, MessageCircle, Pencil, Phone, UserRoundCheck } from "lucide-react";
import Link from "@/components/SiteLink";
import { getTranslations } from "next-intl/server";

import { Avatar } from "@/components/account/Avatar";
import { NotifySwitch } from "@/components/account/NotifySwitch";
import type { Locale } from "@/i18n/routing";
import { accountSectionHref, recentActivity } from "@/lib/account-sections";
import { localizedPath } from "@/lib/routes";
import type { Account, Candidate, Chat } from "@/lib/types";

const PHOTO_WIDTHS = [640, 1200] as const;

type Props = {
  account: Account;
  locale: Locale;
  /** the account page's address, the sections are its ?tab= */
  base: string;
  chats: Chat[];
  candidates: Candidate[];
  hasResume: boolean;
  firmName: string | null;
};

/** The first view of the account: who I am, my resume and my business at a glance, what happened lately. */
export async function AccountOverview({ account, locale, base, chats, candidates, hasResume, firmName }: Props) {
  const t = await getTranslations("account.cabinet");
  const profile = accountSectionHref(base, "profile");
  const when = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Madrid" });
  const activity = recentActivity(chats, candidates);
  const firstName = (account.name || "").trim().split(/\s+/)[0];

  return (
    <section className="cabinet-overview">
      <h2>{t("overviewTitle")}</h2>
      <p className="cabinet-overview__hello">{firstName ? t("hello", { name: firstName }) : t("helloNoName")}</p>

      <div className="cabinet-card cabinet-me">
        <Avatar account={account} size={88} />
        <div className="cabinet-me__who">
          <strong>{account.name || account.email}</strong>
          {/* without a name the email is already the heading: once is enough */}
          {account.name && account.email && (
            <span>
              <Mail size={16} aria-hidden /> {account.email}
            </span>
          )}
          {account.phone && (
            <span>
              <Phone size={16} aria-hidden /> {account.phone}
            </span>
          )}
        </div>
        <Link href={profile} className="btn btn--outline btn--sm">
          <Pencil size={15} aria-hidden /> {t("editProfile")}
        </Link>
      </div>

      <div className="cabinet-pair">
        <div className="cabinet-card cabinet-tile">
          <span className="cabinet-tile__icon" aria-hidden>
            {hasResume ? <UserRoundCheck size={26} /> : <FileText size={26} />}
          </span>
          <div>
            <strong>{t("resumeTitle")}</strong>
            <p>{hasResume ? t("resumeReady") : t("resumeText")}</p>
          </div>
          <Link href={`${profile}#resume`} className="btn btn--primary btn--block">
            {hasResume ? t("resumeEdit") : t("resumeCreate")}
          </Link>
        </div>
        <div className="cabinet-card cabinet-tile">
          <span className="cabinet-tile__icon" aria-hidden>
            <BriefcaseBusiness size={26} />
          </span>
          <div>
            <strong>{t("businessTitle")}</strong>
            <p>{firmName ?? t("businessText")}</p>
          </div>
          <Link href={`${profile}#business`} className="btn btn--primary btn--block">
            {firmName ? t("businessEdit") : t("businessCreate")}
          </Link>
        </div>
      </div>

      <div className="cabinet-card cabinet-activity">
        <h3>{t("activityTitle")}</h3>
        {activity.length === 0 ? (
          <div className="cabinet-activity__empty">
            <FileText size={44} aria-hidden />
            <p>{t("activityEmpty")}</p>
          </div>
        ) : (
          <ul>
            {activity.map((line) => (
              <li key={`${line.type}-${line.at}-${line.who}`}>
                <Link href={accountSectionHref(base, line.type === "message" ? "messages" : "ads")}>
                  {line.type === "message" ? <MessageCircle size={18} aria-hidden /> : <UserRoundCheck size={18} aria-hidden />}
                  <span>
                    {t(line.type === "message" ? "activityMessage" : "activityCandidate", { name: line.who, title: line.title })}
                    {line.unread > 0 && <b className="cabinet-activity__unread">{line.unread}</b>}
                  </span>
                  <time dateTime={line.at}>{when.format(new Date(line.at))}</time>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** The right column of the overview: the PRO invitation and the notice switch. */
export async function AccountSide({ account, locale, base }: { account: Account; locale: Locale; base: string }) {
  const t = await getTranslations("account.cabinet");
  return (
    <aside className="cabinet-side">
      <section className="cabinet-pro">
        <p className="cabinet-pro__brand">
          Citobazar <span>PRO</span>
        </p>
        <p className="cabinet-pro__lead">{t("proLead")}</p>
        <img
          className="cabinet-pro__photo"
          src={`/account/pro-business-${PHOTO_WIDTHS[0]}.webp`}
          srcSet={PHOTO_WIDTHS.map((w) => `/account/pro-business-${w}.webp ${w}w`).join(", ")}
          sizes="(max-width: 900px) 100vw, 330px"
          alt=""
          loading="lazy"
          decoding="async"
        />
        <Link href={localizedPath(locale, { type: "agency", key: "pro" })} className="btn btn--primary btn--block">
          {t("proMore")} <ArrowRight size={16} aria-hidden />
        </Link>
      </section>
      <section className="cabinet-card cabinet-notify">
        <h3>{t("notifyTitle")}</h3>
        <NotifySwitch on={account.notify_email !== false} label={t("notifyMessages")} />
        <Link href={accountSectionHref(base, "notifications")} className="cabinet-notify__more">
          {t("notifySetup")} <ArrowRight size={15} aria-hidden />
        </Link>
      </section>
    </aside>
  );
}
