<script lang="ts">
  import type { TalentTree } from "./teammate-detail";

  let {
    tree,
    activeIds,
    directTalents,
    label,
  }: {
    tree: TalentTree;
    activeIds: ReadonlySet<number>;
    directTalents: boolean;
    label: string;
  } = $props();

  const art = "/images/teammate/talent_";
  const largeFrame = $derived(`${art}icon_${tree.theme.frame}.png`);
  const background = $derived(
    `url("${art}bg_left_${tree.classId}.png"), url("${art}bg_right_${tree.classId}.png")`,
  );
  // The game lights a branch only when both ends are active.
  const links = $derived.by(() => {
    const nodes = new Map(tree.nodes.map((node) => [node.id, node]));
    let lit = "";
    let dim = "";
    for (const from of tree.nodes) {
      for (const id of from.next) {
        const to = nodes.get(id)!;
        const segment = `M${from.x} ${from.y}L${to.x} ${to.y}`;
        if (activeIds.has(from.id) && activeIds.has(id)) lit += segment;
        else dim += segment;
      }
    }
    return { lit, dim };
  });
</script>

<svg
  width="100%"
  height="100%"
  viewBox="-8 -8 256 436"
  role="img"
  aria-label={label}
  style:background-image={background}
>
  <path d={links.dim} fill="none" stroke="#ffffff32" stroke-width="1.4" />
  <path d={links.lit} fill="none" stroke={tree.theme.line} stroke-width="1.5" />
  {#each tree.nodes as node (node.id)}
    {@const stat = node.type === 1}
    {@const root = node.type === 5}
    {@const size = stat ? 14 : root ? 25 : 22}
    {@const icon = stat ? 8 : root ? 18 : 16}
    <g
      transform={`translate(${node.x} ${node.y})`}
      opacity={activeIds.has(node.id) ? 1 : stat && !directTalents ? 0.72 : 0.4}
    >
      <image
        href={stat
          ? `${art}icon_active.png`
          : root
            ? `${art}icon_genre.png`
            : largeFrame}
        x={-size / 2}
        y={-size / 2}
        width={size}
        height={size}
      />
      <image
        href={node.icon}
        x={-icon / 2}
        y={-icon / 2}
        width={icon}
        height={icon}
      />
    </g>
  {/each}
</svg>

<style>
  svg {
    background-position:
      left top,
      right top;
    background-size: 66% auto;
    background-repeat: no-repeat;
  }
</style>
