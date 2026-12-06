"use client";

import { BarChart3 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { getAdStats } from "@/app/[locale]/my-actions";
import type { AdStatsData } from "@/lib/types";

const PERIODS: AdStatsData["days"][] = [7, 30, 90];

/** "Statistics" under one of my ads: opened on demand, so the list itself stays one request. */
export function AdStats({ id }: { id: number }) {
  const t = useTranslations("myAds");
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<AdStatsData["days"]>(30);
  const [stats, setStats] = useState<AdStatsData | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // the latest request: an answer to an older one (another period) is dropped
  const asked = useRef(0);

  async function load(period: AdStatsData["days"]) {
    const ticket = ++asked.current;
    setDays(period);
    // never the numbers of the previous period under the new one
    setStats(null);
    setFailed(false);
    setBusy(true);
    const got = await getAdStats(id, period);
    if (ticket !== asked.current) return;
    setStats(got);
    setFailed(got === null);
    setBusy(false);
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && !stats && !busy) void load(days);
  }

  const numbers = stats && [
    { key: "statsViews", value: stats.views },
    { key: "statsVisitors", value: stats.visitors },
    { key: "statsContacts", value: stats.contacts },
    { key: "statsApplications", value: stats.applications },
    { key: "statsFavorites", value: stats.favorites },
  ];
  const peak = stats ? Math.max(1, ...stats.by_day.map((d) => d.views)) : 1;

  return (
    <div className="ad-stats">
      <button type="button" className="link-button" aria-expanded={open} onClick={toggle}>
        <BarChart3 size={14} aria-hidden /> {t("stats")}
      </button>
      {open && (
        <div className="ad-stats__body">
          <select
            value={days}
            disabled={busy}
            aria-label={t("statsPeriod")}
            onChange={(event) => void load(Number(event.target.value) as AdStatsData["days"])}
          >
            {PERIODS.map((period) => (
              <option key={period} value={period}>
                {t("statsDays", { count: period })}
              </option>
            ))}
          </select>
          {failed && (
            <p className="form-error" role="alert">
              {t("statsFailed")}
            </p>
          )}
          {numbers && (
            <dl className="ad-stats__numbers">
              {numbers.map((n) => (
                <div key={n.key}>
                  <dt>{t(n.key as "statsViews")}</dt>
                  <dd>{n.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {stats &&
            (stats.by_day.length === 0 ? (
              <p className="muted small">{t("statsNone")}</p>
            ) : (
              // views per day as plain bars; the number is in the title for the exact count
              <ol className="ad-stats__days" aria-hidden>
                {stats.by_day.map((d) => (
                  <li key={d.day} title={`${d.day}: ${d.views}`} style={{ height: `${(d.views / peak) * 100}%` }} />
                ))}
              </ol>
            ))}
        </div>
      )}
    </div>
  );
}
