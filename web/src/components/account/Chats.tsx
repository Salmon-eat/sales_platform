"use client";

import { ArrowLeft, Ban, Camera, Send } from "lucide-react";
import Link from "@/components/SiteLink";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { hideChat, openChat, replyInChat, setChatBlock } from "@/app/[locale]/chat-actions";
import { ReportMessage } from "@/components/account/ReportMessage";
import { RequestCard } from "@/components/account/RequestCard";
import { useMe } from "@/components/MeProvider";
import { asLocale } from "@/i18n/routing";
import { prefixed } from "@/lib/routes";
import { eventKey, formatMadrid } from "@/lib/contact-request";
import type { Chat, ChatDetail, DirectMessage } from "@/lib/types";

/** "My messages": the list of conversations on the left, the open one on the right. */
export function Chats({ initial }: { initial: Chat[] }) {
  const t = useTranslations("chats");
  const tr = useTranslations("request");
  const locale = asLocale(useLocale());
  const { refresh: refreshMe } = useMe();
  const [list, setList] = useState(initial);
  const [open, setOpen] = useState<ChatDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });

  useEffect(() => {
    setList(initial);
  }, [initial]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  async function select(id: number) {
    setBusy(true);
    setFailed(false);
    const chat = await openChat(id, locale);
    setBusy(false);
    if (!chat) return;
    setOpen(chat);
    setList((current) => current.map((item) => (item.id === id ? { ...item, unread: 0 } : item)));
    // the chat is read now: the header's badge (loaded in the browser) counts again
    refreshMe();
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open) return;
    const form = event.currentTarget;
    const text = String(new FormData(form).get("text") ?? "").trim();
    if (!text) return;
    const chatId = open.id;
    setFailed(false);
    setBusy(true);
    const result = await replyInChat(chatId, text, locale);
    setBusy(false);
    if (result.ok) {
      showIfStillOpen(chatId, () => result.chat);
      form.reset();
    } else if (result.error === "blocked") {
      // blocked from the other side meanwhile: show the conversation as it is now
      showIfStillOpen(chatId, (chat) => ({ ...chat, can_write: false }));
    } else {
      setFailed(true);
    }
  }

  /** An answer may come after the person moved to another chat; it only updates the one it is about. */
  function showIfStillOpen(chatId: number, next: (chat: ChatDetail) => ChatDetail) {
    setOpen((current) => (current?.id === chatId ? next(current) : current));
  }

  async function toggleBlock() {
    if (!open) return;
    if (!open.i_blocked && !window.confirm(t("blockConfirm"))) return;
    const chatId = open.id;
    const block = !open.i_blocked;
    setFailed(false);
    setBusy(true);
    const result = await setChatBlock(chatId, block, locale);
    setBusy(false);
    if (!result.ok) {
      setFailed(true);
      return;
    }
    const fresh = result.chat;
    if (fresh) {
      showIfStillOpen(chatId, () => fresh);
      return;
    }
    // the block changed but the fresh copy did not come: writing stays off and the person is told to
    // reopen the chat, which loads it again
    showIfStillOpen(chatId, (chat) => ({ ...chat, i_blocked: block, can_write: false }));
    setFailed(true);
  }

  /** A request step is a line of its own: what happened, the time it names, and the words that came with it. */
  function eventLine(message: DirectMessage): string | null {
    const request = open?.requests.find((r) => r.id === message.event?.request_id);
    if (!message.event || !request) return null;
    const moment = message.event.proposed_at ? formatMadrid(message.event.proposed_at, locale) : "";
    return tr(`events.${eventKey(request.kind, message.event)}`, { moment });
  }

  async function remove(id: number) {
    await hideChat(id);
    setList((current) => current.filter((item) => item.id !== id));
    if (open?.id === id) setOpen(null);
  }

  if (list.length === 0) {
    return (
      <section className="chats">
        <h2>{t("title")}</h2>
        <p className="muted">{t("empty")}</p>
      </section>
    );
  }

  return (
    <section className="chats">
      <h2>{t("title")}</h2>
      <div className={open ? "chats__layout chats__layout--open" : "chats__layout"}>
        <ul className="chat-list">
          {list.map((chat) => (
            <li key={chat.id}>
              <button
                type="button"
                className={open?.id === chat.id ? "chat-row chat-row--on" : "chat-row"}
                onClick={() => select(chat.id)}
              >
                <span className="chat-row__photo">
                  {chat.listing_photo ? <img src={chat.listing_photo} alt="" /> : <Camera size={16} aria-hidden />}
                </span>
                <span className="chat-row__text">
                  <strong>{chat.other_name}</strong>
                  <small className="muted">{chat.listing_title}</small>
                  <small className="chat-row__last">
                    {chat.last_text || (chat.last_event ? tr(`events.list_${chat.last_event.action}`) : "")}
                  </small>
                </span>
                {chat.unread > 0 && <span className="chat-row__unread">{chat.unread}</span>}
              </button>
            </li>
          ))}
        </ul>

        <div className="chat-thread">
          {!open ? (
            <p className="muted">{t("pick")}</p>
          ) : (
            <>
              <header className="chat-thread__head">
                <button type="button" className="link-button chat-thread__back" onClick={() => setOpen(null)}>
                  <ArrowLeft size={15} aria-hidden /> {t("back")}
                </button>
                <div>
                  <strong>{open.other_name}</strong>
                  <div className="muted small">
                    {open.listing_path ? (
                      <Link href={prefixed(locale, open.listing_path)} className="text-link">
                        {open.listing_title}
                      </Link>
                    ) : (
                      open.listing_title
                    )}
                    {" · "}
                    {t(open.selling ? "asSeller" : "asBuyer")}
                  </div>
                </div>
                <div className="chat-thread__tools">
                  <button type="button" className="link-button" onClick={toggleBlock} disabled={busy}>
                    <Ban size={14} aria-hidden /> {open.i_blocked ? t("unblock") : t("block")}
                  </button>
                  <button type="button" className="link-button" onClick={() => remove(open.id)}>
                    {t("hide")}
                  </button>
                </div>
              </header>

              {open.requests.length > 0 && (
                <div className="chat-requests">
                  {open.requests.map((request) => (
                    <RequestCard
                      key={request.id}
                      chatId={open.id}
                      request={request}
                      onChanged={(chat) => showIfStillOpen(open.id, () => chat)}
                    />
                  ))}
                </div>
              )}

              <ol className="chat-messages">
                {open.messages.map((message) => (
                  <li
                    key={message.id}
                    className={`${message.mine ? "bubble bubble--mine" : "bubble"}${message.event ? " bubble--event" : ""}`}
                  >
                    {message.event && <p className="bubble__event">{eventLine(message)}</p>}
                    {message.text && <p>{message.text}</p>}
                    <time dateTime={message.created_at}>{time.format(new Date(message.created_at))}</time>
                    {/* a step line alone is ours, not the other side's words: nothing to report */}
                    {!message.mine && message.text && <ReportMessage chatId={open.id} messageId={message.id} />}
                  </li>
                ))}
                <div ref={bottom} />
              </ol>

              {failed && (
                <p className="form-error" role="alert">
                  {t("failed")}
                </p>
              )}
              {open.can_write ? (
                <form className="chat-send" onSubmit={send}>
                  <textarea name="text" rows={2} maxLength={2000} required placeholder={t("placeholder")} />
                  <button type="submit" className="btn btn--primary" disabled={busy} aria-label={t("send")}>
                    <Send size={16} aria-hidden />
                  </button>
                </form>
              ) : (
                <p className="chat-closed muted">{open.i_blocked ? t("blockedByMe") : t("cannotWrite")}</p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
