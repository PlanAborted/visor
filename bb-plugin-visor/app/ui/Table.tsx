// A two-column table, for a comparison read across: if you answer this, then that; today, after.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ink, line, radius, space, surface, type } from "./tokens";

export interface PairRow {
  key: string;
  left: ReactNode;
  right: ReactNode;
}

/**
 * Two labelled columns in a frame, one row per case. The left column names the case, the right one what follows from
 * it. With `caseNames` off the two columns are peers (today, after), and the left one is not set apart.
 */
export function PairTable({ head, rows, caseNames = true }: { head: readonly [string, string]; rows: readonly PairRow[]; caseNames?: boolean }) {
  const cell = cn(space.px[3], space.py[2], "align-top text-left [overflow-wrap:anywhere]");
  return (
    <div className={cn("min-w-0 overflow-hidden", radius.box, line.all)}>
      <table className="w-full table-fixed border-collapse">
        <thead className={surface.box}>
          <tr>
            {head.map((label) => (
              <th key={label} scope="col" className={cn(cell, "w-1/2", type.label, ink[3])}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className={line.top}>
              {caseNames ? <th scope="row" className={cn(cell, type.body, "font-semibold", ink[1])}>{row.left}</th> : <td className={cn(cell, type.body, ink[1])}>{row.left}</td>}
              <td className={cn(cell, type.body, ink[1])}>{row.right}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
