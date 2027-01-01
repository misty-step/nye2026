/** Packs are typed with straight quotes. The TV sets them large, so turn them. */
export const curly = (text) => text
  .replace(/'(?=\d\ds?\b)/g, "’")
  .replace(/(^|[\s([{—–\/“])"/g, "$1“").replace(/"/g, "”")
  .replace(/(^|[\s([{—–\/“])'/g, "$1‘").replace(/'/g, "’");
