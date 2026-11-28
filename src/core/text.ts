/** Keep a prefix within the UTF-16 limit without cutting a supplementary character. */
export function textPrefix(text: string, limit: number): string {
  const last = text.codePointAt(limit - 1) ?? 0
  return text.slice(0, last > 0xffff ? limit - 1 : limit)
}
