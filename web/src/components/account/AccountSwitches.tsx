import { getTranslations } from "next-intl/server";

import { setNewsletter, setNotifyEmail } from "@/app/[locale]/account-actions";
import { ToggleSwitch } from "@/components/account/ToggleSwitch";
import type { Account } from "@/lib/types";

/** The two letters a person can switch: the notice about waiting messages, and the newsletter. */
export async function AccountSwitches({ account }: { account: Account }) {
  const t = await getTranslations("account.cabinet");
  return (
    <>
      <ToggleSwitch on={account.notify_email !== false} label={t("notifyMessages")} action={setNotifyEmail} />
      <ToggleSwitch on={account.marketing === "on"} label={t("newsletter")} action={setNewsletter} />
    </>
  );
}
