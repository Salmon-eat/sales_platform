"use client";

import { Flag } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";

import { reportChatMessage } from "@/app/[locale]/chat-actions";
import type { MessageReportReason } from "@/lib/types";

const REASONS: MessageReportReason[] = ["spam", "fraud", "offensive", "other"];

/** "Report" under a message the other side wrote: a reason, then it goes to the team. */
export function ReportMessage({ chatId, messageId }: { chatId: number; messageId: number }) {
  const t = useTranslations("chats");
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "sent" | "failed">("idle");

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const why = String(new FormData(event.currentTarget).get("reason") ?? "other") as MessageReportReason;
    setState("busy");
    const result = await reportChatMessage(chatId, messageId, why);
    setState(result.ok ? "sent" : "failed");
  }

  if (state === "sent") return <small className="muted">{t("reported")}</small>;
  if (!open) {
    return (
      <button type="button" className="link-button bubble__report" onClick={() => setOpen(true)}>
        <Flag size={12} aria-hidden /> {t("report")}
      </button>
    );
  }
  return (
    <form className="bubble__report-form" onSubmit={send}>
      <label className="field">
        <span>{t("reportWhy")}</span>
        <select name="reason" defaultValue="offensive">
          {REASONS.map((why) => (
            <option key={why} value={why}>
              {t(`reason_${why}`)}
            </option>
          ))}
        </select>
      </label>
      {state === "failed" && (
        <p className="form-error" role="alert">
          {t("failed")}
        </p>
      )}
      <div className="report__actions">
        <button type="submit" className="btn btn--outline btn--sm" disabled={state === "busy"}>
          {t("reportSend")}
        </button>
        <button type="button" className="link-button" onClick={() => setOpen(false)}>
          {t("reportCancel")}
        </button>
      </div>
    </form>
  );
}
