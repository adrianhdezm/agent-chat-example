/** Whether each word of a search is somewhere in the text, in any case and any order. A blank search is in every text. */
export function hasEveryWord(text: string, search: string): boolean {
  const lowerText = text.toLowerCase();
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => lowerText.includes(word));
}
