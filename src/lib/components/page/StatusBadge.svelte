<!--
  A state shown as dot + text, never color alone: `on` filled green, `warn`
  hollow amber ("on, but hidden here"), `off` muted.
-->
<script lang="ts" module>
  export type StatusTone = "on" | "warn" | "off";
</script>

<script lang="ts">
  interface Props {
    tone: StatusTone;
    text: string;
  }

  let { tone, text }: Props = $props();
</script>

<span
  class="inline-flex items-center gap-1.5 text-xs {tone === 'off'
    ? 'text-muted-foreground'
    : 'text-foreground'}"
  role="status"
>
  <span
    class="size-2 shrink-0 rounded-full {tone === 'on'
      ? 'bg-emerald-500'
      : tone === 'warn'
        ? 'border-[1.5px] border-amber-500'
        : 'bg-muted-foreground/40'}"
    aria-hidden="true"
  ></span>
  {text}
</span>
