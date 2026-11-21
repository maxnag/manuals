/**
 * Category list of a validated request field: a repeated form or query field arrives as an array, a single one as a
 * string. Each name is trimmed
 *
 * @param {string | string[] | undefined} value
 *
 * @returns {string[]}
 */
export const categoryList = (value: string | readonly string[] | undefined): string[] => [value ?? []].flat().map(name => name.trim());

/**
 * The same list for class-transformer before validation, where the value is not checked yet: a value that is not a
 * string is left for the validators to refuse
 *
 * @param {{ value: unknown }} params
 *
 * @returns {unknown}
 */
export const toCategoryList = ({ value }: { value: unknown }): unknown =>
  value === undefined ? undefined : [value].flat().map(item => (typeof item === 'string' ? item.trim() : item));
