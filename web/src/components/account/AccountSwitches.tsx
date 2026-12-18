import { getTranslations } from "next-intl/server";

import { setNewsletter, setNotifyEmail } from "@/app/[locale]/account-actions";
import { ToggleSwitch } from "@/components/account/ToggleSwitch";
import type { Account } from "@/lib/types";

/** The two letters a person can switch: the notice about waiting messages, and the newsletter, which
 * waits for the confirming link before it counts (the note says where that letter went). */
export async function AccountSwitches({ account }: { account: Account }) {
  const t = await getTranslations("account.cabinet");
  const newsletter = account.marketing ?? "off";
  return (
    <>
      <ToggleSwitch on={account.notify_email !== false} label={t("notifyMessages")} action={setNotifyEmail} />
      <ToggleSwitch on={newsletter !== "off"} label={t("newsletter")} action={setNewsletter} />
      {newsletter === "asked" && (
        <p className="toggle-switch__note" role="status">
          {t("newsletterAsked", { email: account.email ?? "" })}
        </p>
      )}
    </>
  );
}
