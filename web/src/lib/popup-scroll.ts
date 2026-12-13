/** Height of the sticky row with the close button on top of every drop-down (components/PopupTop). */
export const POPUP_TOP_PX = 34;

/**
 * Where a drop-down list must scroll so one of its rows is in sight: below the sticky top row, above
 * the bottom edge. Returns the list's new scrollTop; a row already in sight leaves it as it is.
 */
export function scrollToShow(
  scrollTop: number,
  viewHeight: number,
  rowTop: number,
  rowHeight: number,
  cover = POPUP_TOP_PX,
): number {
  if (rowTop - cover < scrollTop) return Math.max(0, rowTop - cover);
  if (rowTop + rowHeight > scrollTop + viewHeight) return rowTop + rowHeight - viewHeight;
  return scrollTop;
}

/**
 * Bring a row of a drop-down into sight by scrolling that list alone. scrollIntoView would move every
 * scrolling box around it too, the page included, and shift a form the visitor is filling in.
 */
export function revealInList(list: HTMLElement | null, row: Element | null | undefined): void {
  if (!list || !(row instanceof HTMLElement)) return;
  const rowTop = row.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientTop + list.scrollTop;
  list.scrollTop = scrollToShow(list.scrollTop, list.clientHeight, rowTop, row.offsetHeight);
}
