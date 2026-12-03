/** Reveal the text itself without moving focus out of the find input. */
export function revealSearchRange(range: Range, boundary: HTMLElement) {
  if (!boundary.contains(range.startContainer) || !boundary.contains(range.endContainer)) return;
  let element = range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
  for (; element; element = element.parentElement) {
    if (element instanceof HTMLElement) {
      const style = getComputedStyle(element);
      // Recompute after each inner scroll (e.g. a wide code block inside the document).
      const target = Array.from(range.getClientRects()).find(rect => rect.height > 0) ?? range.getBoundingClientRect();
      const box = element.getBoundingClientRect();
      const top = box.top + element.clientTop;
      const left = box.left + element.clientLeft;
      const bottom = top + element.clientHeight;
      const right = left + element.clientWidth;
      let x = 0, y = 0;
      if (target.height > 0 && element.clientHeight > 0 && element.scrollHeight > element.clientHeight && /^(auto|scroll|overlay)$/.test(style.overflowY)) {
        if (target.top < top + 8 || target.bottom > bottom - 8) y = target.height > element.clientHeight - 16 ? target.top - top - 8 : target.top + target.height / 2 - top - element.clientHeight / 2;
      }
      if (target.height > 0 && element.clientWidth > 0 && element.scrollWidth > element.clientWidth && /^(auto|scroll|overlay)$/.test(style.overflowX)) {
        if (target.left < left + 8 || target.width > element.clientWidth - 16) x = target.left - left - 8;
        else if (target.right > right - 8) x = target.right - right + 8;
      }
      if (x || y) element.scrollBy({ left: x, top: y, behavior: 'instant' });
    }
    if (element === boundary) break;
  }
}
