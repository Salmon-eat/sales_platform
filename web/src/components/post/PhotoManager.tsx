"use client";

import { ArrowLeft, ArrowRight, Camera, Star, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { deletePhoto, orderPhotos } from "@/app/[locale]/my-actions";

export type Photo = { id: number; thumb: string };

type Props = {
  listingId: number;
  photos: Photo[];
  onChange: (photos: Photo[]) => void;
  max: number;
  onError: (code: string) => void;
};

/** Moves one photo to another place in the list. */
function moved(photos: Photo[], from: number, to: number): Photo[] {
  const next = [...photos];
  const [photo] = next.splice(from, 1);
  next.splice(to, 0, photo);
  return next;
}

/**
 * The photos of a saved ad: add, remove and put them in order. The first one is the cover.
 * On a computer a photo is dragged; on a phone (no drag there) and for the keyboard the arrows and
 * "make it the cover" do the same. Every change of order is saved at once.
 */
export function PhotoManager({ listingId, photos, onChange, max, onError }: Props) {
  const t = useTranslations("post");
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function reorder(next: Photo[]) {
    const before = photos;
    onChange(next);
    const result = await orderPhotos(listingId, next.map((photo) => photo.id));
    if (!result.ok) {
      onChange(before);
      onError(result.error ?? "generic");
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    let list = photos;
    for (const file of Array.from(files).slice(0, max - photos.length)) {
      const response = await fetch(`/api/my/listings/${listingId}/photos`, { method: "POST", body: file });
      const body = await response.json().catch(() => null);
      if (response.ok && body) {
        list = [...list, { id: body.id, thumb: body.thumb }];
        onChange(list);
      } else onError(body?.detail ?? body?.error ?? "photo_failed");
    }
    setBusy(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function remove(id: number) {
    await deletePhoto(listingId, id);
    onChange(photos.filter((photo) => photo.id !== id));
  }

  return (
    <div className="photo-manager">
      <p className="muted small">
        {t("photosHint", { count: max })} {photos.length > 1 && t("photosOrderHint")}
      </p>
      <ul className="photo-grid photo-grid--ordered">
        {photos.map((photo, index) => (
          <li
            key={photo.id}
            draggable
            className={dragged === index ? "photo-grid__item photo-grid__item--dragged" : "photo-grid__item"}
            onDragStart={() => setDragged(index)}
            onDragEnd={() => setDragged(null)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged !== null && dragged !== index) reorder(moved(photos, dragged, index));
              setDragged(null);
            }}
          >
            <img src={photo.thumb} alt="" draggable={false} />
            {index === 0 && <span className="photo-grid__cover">{t("cover")}</span>}
            <button
              type="button"
              className="photo-grid__remove"
              onClick={() => remove(photo.id)}
              aria-label={t("removePhoto")}
            >
              <Trash2 size={14} />
            </button>
            {photos.length > 1 && (
              <span className="photo-grid__tools">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => reorder(moved(photos, index, index - 1))}
                  aria-label={t("moveEarlier")}
                >
                  <ArrowLeft size={14} />
                </button>
                {index > 0 && (
                  <button type="button" onClick={() => reorder(moved(photos, index, 0))} aria-label={t("makeCover")}>
                    <Star size={14} />
                  </button>
                )}
                <button
                  type="button"
                  disabled={index === photos.length - 1}
                  onClick={() => reorder(moved(photos, index, index + 1))}
                  aria-label={t("moveLater")}
                >
                  <ArrowRight size={14} />
                </button>
              </span>
            )}
          </li>
        ))}
        {photos.length < max && (
          <li className="photo-grid__add">
            <label aria-busy={busy}>
              <Camera size={20} aria-hidden />
              <span>{t("addPhoto")}</span>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                hidden
                disabled={busy}
                onChange={(event) => upload(event.target.files)}
              />
            </label>
          </li>
        )}
      </ul>
    </div>
  );
}
