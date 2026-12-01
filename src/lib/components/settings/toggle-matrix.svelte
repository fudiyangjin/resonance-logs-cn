<!--
  A grid of switches that share their rows and columns, e.g. "self / others"
  × "ability score / season strength". One description for the whole grid;
  each checkbox keeps its full label for screen readers and the tooltip.
-->
<script lang="ts" module>
  export type ToggleMatrixCell = {
    checked: boolean;
    onchange: (checked: boolean) => void;
    /** Full name of this one switch (aria-label + tooltip). */
    label: string;
  };

  export type ToggleMatrixRow = {
    label: string;
    cells: ToggleMatrixCell[];
  };
</script>

<script lang="ts">
  interface Props {
    label?: string;
    description?: string;
    columns: string[];
    rows: ToggleMatrixRow[];
  }

  let { label, description, columns, rows }: Props = $props();
</script>

<div class="space-y-2 px-3 py-2.5">
  {#if label || description}
    <div>
      {#if label}
        <div class="text-foreground text-sm font-medium">{label}</div>
      {/if}
      {#if description}
        <div class="text-muted-foreground mt-0.5 text-xs leading-relaxed">
          {description}
        </div>
      {/if}
    </div>
  {/if}
  <div
    class="border-border/50 inline-grid items-center overflow-hidden rounded-md border text-sm"
    style:grid-template-columns={`minmax(7rem, auto) repeat(${columns.length}, minmax(4.5rem, auto))`}
    role="group"
    aria-label={label}
  >
    <span class="bg-muted/40 px-3 py-1.5"></span>
    {#each columns as column (column)}
      <span
        class="bg-muted/40 text-muted-foreground px-3 py-1.5 text-center text-xs font-medium"
      >
        {column}
      </span>
    {/each}
    {#each rows as row (row.label)}
      <span class="text-foreground border-border/40 border-t px-3 py-2">
        {row.label}
      </span>
      {#each row.cells as cell (cell.label)}
        <label
          class="border-border/40 hover:bg-muted/30 flex cursor-pointer justify-center border-t px-3 py-2"
          title={cell.label}
        >
          <input
            type="checkbox"
            class="accent-primary h-4 w-4 cursor-pointer"
            checked={cell.checked}
            aria-label={cell.label}
            onchange={(event) => cell.onchange(event.currentTarget.checked)}
          />
        </label>
      {/each}
    {/each}
  </div>
</div>
