/**
 * @file The one look of second-level navigation. bits-ui tabs, the monitor
 * pages' grouped tab bar and the DPS route tabs all use these classes; custom
 * triggers set `data-state="active" | "inactive"` so the same selectors apply.
 */

export const TABS_LIST_CLASS =
  "bg-muted text-muted-foreground inline-flex h-9 w-fit items-center justify-center rounded-lg p-[3px]";

export const TABS_TRIGGER_CLASS =
  "cursor-pointer hover:bg-muted/30 data-[state=active]:bg-card/40 data-[state=active]:border-border data-[state=active]:text-foreground dark:data-[state=active]:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 text-foreground dark:text-muted-foreground inline-flex h-full flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2 py-1 text-sm font-medium transition-[color,box-shadow] focus-visible:outline-1 focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50 data-[state=active]:shadow-sm [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0";
