export interface Entry<T> {
  thing: T;
  fields: string[];
}

/** Lower case with no accents or punctuation, so "St. Ives" is St Ives and "King's Lynn" is Kings Lynn */
export const plain = (text = '') =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/['‘’`\p{M}]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Works out what each thing can be found by, best first, so there's less to do on every key press */
export const index = <T>(things: T[], fields: (thing: T) => (string | undefined)[]): Entry<T>[] =>
  things.map((thing) => ({ thing, fields: fields(thing).map(plain) }));

/** Everything with all of the words in it somewhere, starting with whatever starts that way */
export function find<T>(entries: Entry<T>[], query: string): T[] {
  const typed = plain(query);
  if (typed.length < 2) return [];
  const words = typed.split(' ');
  const rank = ({ fields }: Entry<T>) => {
    const first = fields.findIndex((field) => field.startsWith(typed));
    if (first < 0) return fields.length;
    // York itself goes above Yorkshire
    return `${fields[first]} `.startsWith(`${typed} `) ? first : first + 0.5;
  };
  return entries
    .filter(({ fields }) => words.every((word) => fields.some((field) => field.includes(word))))
    .sort((a, b) => rank(a) - rank(b))
    .map(({ thing }) => thing);
}
