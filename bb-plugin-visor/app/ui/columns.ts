// The two edges every sheet stands on: signs on the first, words on the second. A sheet's body is as wide as its words
// (ScrollBody in Sheet.tsx), so a heading and a paragraph stand on the words' edge with no class of their own. What a
// fold holds stands a step in from it, on an edge of its own (INSET), and its signs move with its words. A row that has a sign hangs it in the room before
// them (HANG). What shows a claim takes a third column where the sheet is wide, and goes under the claim where it is not.

/** The columns of a row: its sign, what it claims, and what shows it. The sign and the gap after it are 28 px at every width, which HANG and the body's padding count on. */
export const COLUMNS = "grid grid-cols-[16px_minmax(0,1fr)] items-start gap-x-3 max-md:grid-cols-[18px_minmax(0,1fr)] max-md:gap-x-2.5 @xl:grid-cols-[16px_minmax(0,1fr)_min(288px,46%)] max-md:@xl:grid-cols-[18px_minmax(0,1fr)_min(288px,46%)]";
/** Moves a row left by its sign and the gap after it, so its words stand on the words' edge. */
export const HANG = "-ml-7 w-[calc(100%+28px)]";
/** The sign of a row: as tall as one line of the row's own text (lh), so it is centred on the first line of the words at every size. The row carries the text's size. */
export const SIGN = "flex h-[1lh] items-center";
/** The last column of a row, which goes under the one before it where the sheet is narrow. Its links keep its ink, as a theme's link colour may not read at this size. */
export const PROOF = "col-start-2 min-w-0 pt-1 font-normal [overflow-wrap:anywhere] @xl:col-start-3 @xl:pt-px @xl:pl-5 [&_a]:text-inherit [&_button]:text-inherit";
/** How far what a fold holds stands in from the fold's title: 16 px on a phone, where width is short, and 24 on a wider screen. */
export const INSET = "pl-6 max-md:pl-4";
/** The sides of what scrolls on a sheet, as wide as its place allows; a phone has one width for both. */
const PADDED = "pl-[var(--words)] pr-[var(--end)] max-md:[--words:44px] max-md:[--end:16px]";
export const SIDES = `[--words:60px] [--end:32px] ${PADDED}`;
export const SIDES_NARROW = `[--words:40px] [--end:16px] ${PADDED}`;
/** Takes a row on the words' edge across both sides, to the edges of what scrolls, and its content back to where it stood, its sign first. */
export const BLEED = "-ml-[var(--words)] -mr-[var(--end)]";
export const BLED = "pl-[calc(var(--words)-28px)] pr-[var(--end)]";
