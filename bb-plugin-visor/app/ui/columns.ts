// The columns every row of the redesigned screens stands on, a claim, an option or a fold: its mark, its words, and
// what shows them, which goes under the words where the place is narrow.

/** The columns of a row: its mark, what it claims, and what shows it. */
export const COLUMNS = "grid grid-cols-[16px_minmax(0,1fr)] items-start gap-x-3 max-md:grid-cols-[18px_minmax(0,1fr)] max-md:gap-x-2.5 @xl:grid-cols-[16px_minmax(0,1fr)_min(288px,46%)] max-md:@xl:grid-cols-[18px_minmax(0,1fr)_min(288px,46%)]";
/** The last column of a row, which goes under the one before it where the sheet is narrow. Its links keep its ink, as a theme's link colour may not read at this size. */
export const PROOF = "col-start-2 min-w-0 pt-[3px] [overflow-wrap:anywhere] @xl:col-start-3 @xl:pt-0 @xl:pl-5 [&_a]:text-inherit [&_button]:text-inherit";
