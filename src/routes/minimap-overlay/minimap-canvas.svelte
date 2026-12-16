<script lang="ts">
  import type { MinimapEntity, MinimapSnapshot } from "$lib/api";
  import {
    browserFrameApi,
    createFrameInvalidator,
  } from "$lib/hud-scheduler.svelte.js";
  import {
    DEFAULT_MINIMAP_MAP_BACKGROUND_OPACITY,
    SETTINGS,
  } from "$lib/settings-store";
  import { untrack } from "svelte";
  import { slotColor } from "./colors";
  import { hideTeammate, visibleTeamMark } from "./minimap-markers";
  import { MINIMAP_MARKER_DIGITS } from "$lib/minimap-marker-settings";
  import { minimapSkillCasts } from "./minimap-runtime.svelte.js";
  import {
    backdropFill,
    backdropShadowStrength,
    resolveBackdropOpacity,
  } from "./panel-backdrop";
  import { resolveScene } from "./scene-registry";
  import {
    emptySceneView,
    type MapIcon,
    type MechanicRegion,
    type SceneView,
  } from "./scene-types";

  let {
    snapshot,
    pixelRatio: dpr,
  }: { snapshot: MinimapSnapshot | null; pixelRatio: number } = $props();

  let canvas: HTMLCanvasElement | null = $state(null);
  let frameInvalidator = $state.raw<ReturnType<
    typeof createFrameInvalidator
  > | null>(null);
  let arenaCache = $state.raw<{
    key: string;
    canvas: HTMLCanvasElement;
  } | null>(null);

  const PADDING = 10;
  const DEFAULT_BOSS_COLOR = "#ef4444";
  const DEFAULT_LOCAL_RING_COLOR = "#ffffff";
  const DEFAULT_LOCAL_RING_WIDTH = 2;
  const DEFAULT_DEAD_COLOR = "#ef4444";
  const DEFAULT_DEAD_OPACITY = 0.35;
  const TEAM_MARK_SIZE = 20;
  // Canvas redraws are explicitly invalidated when an image finishes loading.
  const teamMarkImages: (HTMLImageElement | null)[] = Array(7).fill(null);
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- Image loads invalidate the canvas directly.
  const iconImages = new Map<string, HTMLImageElement>();
  const minimapSettings = $derived(SETTINGS.minimap.state);
  const mapBackgroundOpacity = $derived(
    resolveBackdropOpacity(
      minimapSettings.mapPanelStyle?.backgroundOpacity,
      DEFAULT_MINIMAP_MAP_BACKGROUND_OPACITY,
    ),
  );

  type Projector = (x: number, z: number) => [number, number];

  function displayName(entity: MinimapEntity): string {
    return entity.name ?? entity.entityUuid;
  }

  const sceneView = $derived.by<SceneView>(() => {
    const currentSnapshot = snapshot;
    if (!currentSnapshot) return emptySceneView();
    const scene = resolveScene(currentSnapshot.sceneId);
    const skillCasts = minimapSkillCasts();
    return untrack(
      () =>
        scene?.resolveView(currentSnapshot, displayName, skillCasts) ??
        emptySceneView(currentSnapshot.entities, currentSnapshot.markers),
    );
  });

  const aspect = $derived.by(() => {
    const { halfForHeight, halfForWidth } = rotatedHalfExtents(sceneView);
    return halfForHeight / halfForWidth;
  });

  function normalizedRotationQuarters(rotationQuarters: number): number {
    return ((Math.trunc(rotationQuarters) % 4) + 4) % 4;
  }

  function rotatedHalfExtents(view: SceneView): {
    halfForWidth: number;
    halfForHeight: number;
  } {
    const isQuarterTurn =
      normalizedRotationQuarters(view.rotationQuarters) % 2 === 1;
    return {
      halfForWidth: isQuarterTurn ? view.worldHalfX : view.worldHalfZ,
      halfForHeight: isQuarterTurn ? view.worldHalfZ : view.worldHalfX,
    };
  }

  function rotateMapPoint(x: number, z: number, rotationQuarters: number) {
    switch (normalizedRotationQuarters(rotationQuarters)) {
      case 1:
        return { x: -z, z: x };
      case 2:
        return { x: -x, z: -z };
      case 3:
        return { x: z, z: -x };
      default:
        return { x, z };
    }
  }

  function makeProjector(
    w: number,
    h: number,
    view: SceneView,
  ): { project: Projector; scale: number } {
    const { halfForWidth, halfForHeight } = rotatedHalfExtents(view);
    const scaleX = (w - PADDING * 2) / (halfForWidth * 2);
    const scaleY = (h - PADDING * 2) / (halfForHeight * 2);
    const scale = Math.min(scaleX, scaleY);
    const cx = w / 2;
    const cy = h / 2;
    return {
      project: (x, z) => {
        const point = rotateMapPoint(x, z, view.rotationQuarters);
        return [cx - point.z * scale, cy - point.x * scale];
      },
      scale,
    };
  }

  function colorFor(entity: MinimapEntity): string {
    const colors = minimapSettings.entityColors;
    if (entity.kind === "boss") return colors.boss ?? DEFAULT_BOSS_COLOR;
    return entity.kind === "local" ? colors.local : colors.teammate;
  }

  function radiusFor(kind: MinimapEntity["kind"]): number {
    const sizes = minimapSettings.entitySizes;
    const raw =
      kind === "boss"
        ? sizes?.boss
        : kind === "teammate"
          ? sizes?.teammate
          : kind === "local"
            ? sizes?.local
            : sizes?.other;
    return Number.isFinite(raw) ? Math.max(1, Math.min(40, raw as number)) : 4;
  }

  function isTeamMember(entity: MinimapEntity): boolean {
    return entity.kind === "local" || entity.kind === "teammate";
  }

  function localRingWidth(): number {
    const width = Number(
      minimapSettings.localRing?.width ?? DEFAULT_LOCAL_RING_WIDTH,
    );
    return Number.isFinite(width) ? Math.max(1, Math.min(6, width)) : 2;
  }

  // Dead team members render with a dedicated style that fully overrides
  // mechanic coloring. Reads are defensive because the overlay window never
  // runs the settings page's defaults backfill (legacy configs may lack the
  // key).
  function deadShape(): "default" | "x" {
    return minimapSettings.deadStyle?.shape === "x" ? "x" : "default";
  }

  function deadColor(): string {
    return minimapSettings.deadStyle?.color ?? DEFAULT_DEAD_COLOR;
  }

  function deadOpacity(): number {
    const opacity = Number(
      minimapSettings.deadStyle?.opacity ?? DEFAULT_DEAD_OPACITY,
    );
    return Number.isFinite(opacity)
      ? Math.max(0.05, Math.min(1, opacity))
      : DEFAULT_DEAD_OPACITY;
  }

  function shouldDrawLocalRing(): boolean {
    return minimapSettings.localRing?.enabled !== false;
  }

  function drawLocalRing(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ) {
    if (!shouldDrawLocalRing()) return;

    const width = localRingWidth();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.strokeStyle =
      minimapSettings.localRing?.color ?? DEFAULT_LOCAL_RING_COLOR;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(cx, cy, radiusFor("local") + width, 0, Math.PI * 2);
    ctx.stroke();
  }

  function shouldDrawLocalFacing(): boolean {
    return minimapSettings.localFacing?.enabled === true;
  }

  // Small arrowhead anchored just outside the self marker, pointing in the
  // player's world facing direction. We derive the screen-space heading by
  // projecting a point one world unit ahead, so map rotation is absorbed by
  // the same projector the dots use.
  function drawLocalFacing(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    entity: MinimapEntity,
    project: Projector,
    color: string,
  ) {
    if (!shouldDrawLocalFacing()) return;
    const facing = entity.facing;
    if (facing === null || facing === undefined || !Number.isFinite(facing)) {
      return;
    }

    const rad = (facing * Math.PI) / 180;
    const [ax, ay] = project(
      entity.x + Math.sin(rad),
      entity.z + Math.cos(rad),
    );
    const dx = ax - cx;
    const dy = ay - cy;
    if (dx === 0 && dy === 0) return;
    const heading = Math.atan2(dy, dx);

    const base =
      radiusFor("local") + (shouldDrawLocalRing() ? localRingWidth() : 0) + 3;
    const length = 7;
    const halfWidth = 4;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.translate(cx, cy);
    ctx.rotate(heading);
    ctx.beginPath();
    ctx.moveTo(base + length, 0);
    ctx.lineTo(base, -halfWidth);
    ctx.lineTo(base, halfWidth);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Upward-pointing triangle centered on (cx, cy), used for every non-team
  // entity so it reads distinctly from team members' circles.
  function drawTriangle(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
  ) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.866, cy + r * 0.5);
    ctx.lineTo(cx - r * 0.866, cy + r * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  // × mark centered on (cx, cy), used for dead team members when the dead
  // style shape is "x". Stroked (not filled), so callers set strokeStyle and
  // lineWidth first.
  function drawX(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
  ) {
    const half = r * 0.866;
    ctx.beginPath();
    ctx.moveTo(cx - half, cy - half);
    ctx.lineTo(cx + half, cy + half);
    ctx.moveTo(cx + half, cy - half);
    ctx.lineTo(cx - half, cy + half);
    ctx.stroke();
  }

  function arenaCacheKey(
    sceneId: number | null,
    cssW: number,
    cssH: number,
    dpr: number,
    view: SceneView,
  ): string {
    return JSON.stringify([
      sceneId,
      cssW,
      cssH,
      dpr,
      normalizedRotationQuarters(view.rotationQuarters),
      view.worldHalfX,
      view.worldHalfZ,
      view.layout,
      // The backdrop fill is baked into the cached layer.
      mapBackgroundOpacity,
    ]);
  }

  function drawArenaBase(
    ctx: CanvasRenderingContext2D,
    cssW: number,
    cssH: number,
    view: SceneView,
  ) {
    ctx.fillStyle = backdropFill(mapBackgroundOpacity);
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.strokeStyle = "rgba(203, 213, 225, 0.72)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, cssW - 2, cssH - 2);

    const { project, scale } = makeProjector(cssW, cssH, view);
    const [ox, oy] = project(0, 0);

    if (view.layout.squares.length > 0) {
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.lineWidth = 1;
      for (const half of view.layout.squares) {
        const s = half * scale;
        ctx.strokeRect(ox - s, oy - s, s * 2, s * 2);
      }
    }

    for (const circle of view.layout.circles) {
      const styled = typeof circle === "number" ? null : circle;
      const radius = typeof circle === "number" ? circle : circle.radius;
      ctx.strokeStyle = styled?.color ?? "rgba(226, 232, 240, 0.85)";
      ctx.lineWidth = styled?.widthPx ?? 1.5;
      ctx.beginPath();
      ctx.arc(ox, oy, radius * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (view.layout.lines.length > 0) {
      ctx.strokeStyle = "rgba(226, 232, 240, 0.9)";
      ctx.lineWidth = 2;
      for (const line of view.layout.lines) {
        const [sx, sy] = project(line.x1, line.z1);
        const [ex, ey] = project(line.x2, line.z2);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
  }

  function resolveArenaLayer(
    key: string,
    cssW: number,
    cssH: number,
    dpr: number,
    view: SceneView,
  ): HTMLCanvasElement | null {
    if (arenaCache?.key === key) return arenaCache.canvas;
    if (typeof document === "undefined") return null;

    try {
      const layer = document.createElement("canvas");
      layer.width = Math.round(cssW * dpr);
      layer.height = Math.round(cssH * dpr);
      const layerContext = layer.getContext("2d");
      if (!layerContext) return null;
      layerContext.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawArenaBase(layerContext, cssW, cssH, view);
      arenaCache = { key, canvas: layer };
      return layer;
    } catch {
      arenaCache = null;
      return null;
    }
  }

  function draw() {
    const el = canvas;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;

    const cssW = el.clientWidth || 360;
    const cssH = el.clientHeight || Math.round(cssW / aspect);
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (el.width !== pxW || el.height !== pxH) {
      el.width = pxW;
      el.height = pxH;
    }
    const view = sceneView;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const cacheKey = arenaCacheKey(
      snapshot?.sceneId ?? null,
      cssW,
      cssH,
      dpr,
      view,
    );
    const arenaLayer = resolveArenaLayer(cacheKey, cssW, cssH, dpr, view);
    if (arenaLayer) {
      ctx.drawImage(arenaLayer, 0, 0, cssW, cssH);
    } else {
      drawArenaBase(ctx, cssW, cssH, view);
    }

    const { project, scale } = makeProjector(cssW, cssH, view);
    const [ox, oy] = project(0, 0);

    for (const region of view.regions) {
      drawRegion(ctx, region, project, scale, ox, oy);
    }
    drawIcons(ctx, project, view.icons);

    for (const entity of view.entities) {
      if (entity.kind === "boss" && minimapSettings.showBoss !== true) {
        continue;
      }

      const colorSlot = view.entityColorSlots.get(entity.entityUuid);
      const team = isTeamMember(entity);
      const safeStatus = view.entitySafeStatus?.get(entity.entityUuid);
      const hasSafeStatus = safeStatus !== undefined && team;
      const hasMechanic = colorSlot !== undefined || hasSafeStatus;
      const teamMark = visibleTeamMark(entity, minimapSettings.showTeamMarks);
      if (
        hideTeammate(
          entity.kind,
          hasMechanic,
          teamMark !== null,
          minimapSettings,
        )
      ) {
        continue;
      }

      const [sx, sy] = project(entity.x, entity.z);
      const dotColor = hasSafeStatus
        ? safeStatus
          ? slotColor(1) // green = inside safe zone
          : slotColor(3) // red = outside safe zone
        : colorSlot === undefined
          ? colorFor(entity)
          : slotColor(colorSlot);
      const teamMarkImage = teamMark === null ? null : teamMarkImages[teamMark];
      if (teamMarkImage) {
        ctx.globalAlpha = entity.isDead ? deadOpacity() : 1;
        ctx.shadowColor = dotColor;
        ctx.shadowBlur = !entity.isDead && hasMechanic ? 12 : 0;
        ctx.drawImage(
          teamMarkImage,
          sx - TEAM_MARK_SIZE / 2,
          sy - TEAM_MARK_SIZE / 2,
          TEAM_MARK_SIZE,
          TEAM_MARK_SIZE,
        );
        continue;
      }

      // Dead team members render with the configured dead style, fully
      // overriding mechanic coloring and glow. Dead bosses/other entities
      // fall through to the regular path and keep the hardcoded dim.
      if (entity.isDead && team) {
        ctx.globalAlpha = deadOpacity();
        ctx.shadowBlur = 0;
        const radius = radiusFor(entity.kind);
        if (deadShape() === "x") {
          ctx.strokeStyle = deadColor();
          ctx.lineWidth = Math.max(1, radius * 0.5);
          drawX(ctx, sx, sy, radius);
        } else {
          ctx.fillStyle = deadColor();
          ctx.beginPath();
          ctx.arc(sx, sy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        if (entity.kind === "local") {
          drawLocalRing(ctx, sx, sy);
          drawLocalFacing(ctx, sx, sy, entity, project, deadColor());
        }
        continue;
      }

      ctx.globalAlpha = entity.isDead
        ? 0.35
        : hasMechanic || entity.kind !== "other"
          ? 1
          : 0.45;
      if (hasMechanic) {
        ctx.shadowColor = dotColor;
        ctx.shadowBlur = 12;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fillStyle = dotColor;
      if (team) {
        ctx.beginPath();
        ctx.arc(sx, sy, radiusFor(entity.kind), 0, Math.PI * 2);
        ctx.fill();
        if (entity.kind === "local") {
          drawLocalRing(ctx, sx, sy);
          drawLocalFacing(ctx, sx, sy, entity, project, colorFor(entity));
        }
      } else {
        drawTriangle(ctx, sx, sy, radiusFor(entity.kind));
      }
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;

    drawMarkers(ctx, project, view.markers);
  }

  // Player markers (标点): drawn from the scene view so they share the same
  // arena-local coordinate space as entities. Each is a colored digit 0..9
  // with a black outline; gated by the `showMarkers` toggle (default off).
  function drawMarkers(
    ctx: CanvasRenderingContext2D,
    project: Projector,
    markers: SceneView["markers"],
  ) {
    if (!minimapSettings.showMarkers) return;
    if (!markers || markers.length === 0) return;

    const colors = minimapSettings.markerColors as
      | Record<string, string>
      | undefined;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.font = "700 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#000000";
    ctx.lineJoin = "round";
    for (const marker of markers) {
      if (
        marker.x === null ||
        marker.x === undefined ||
        marker.z === null ||
        marker.z === undefined
      ) {
        continue;
      }
      const n = marker.marker;
      if (!Number.isInteger(n) || n < 0 || n > 9) continue;
      const [sx, sy] = project(marker.x, marker.z);
      const label = String(n);
      ctx.strokeText(label, sx, sy);
      ctx.fillStyle = colors?.[`m${n}`] ?? "#ffffff";
      ctx.fillText(label, sx, sy);
    }
    ctx.restore();
  }

  function loadedIcon(src: string): HTMLImageElement | null {
    let image = iconImages.get(src);
    if (!image) {
      if (typeof Image === "undefined") return null;
      image = new Image();
      image.onload = () => frameInvalidator?.invalidate();
      image.src = src;
      iconImages.set(src, image);
    }
    return image.complete && image.naturalWidth > 0 ? image : null;
  }

  function drawIcons(
    ctx: CanvasRenderingContext2D,
    project: Projector,
    icons: MapIcon[] | undefined,
  ) {
    if (!icons || icons.length === 0) return;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const icon of icons) {
      ctx.globalAlpha = icon.opacity ?? 1;
      const [sx, sy] = project(icon.x, icon.z);
      const half = icon.sizePx / 2;
      if (icon.caption) {
        ctx.font = "600 11px sans-serif";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#0f172a";
        ctx.strokeText(icon.caption, sx, sy - half - 5);
        ctx.fillStyle = "#fff";
        ctx.fillText(icon.caption, sx, sy - half - 5);
      }
      const image = icon.src ? loadedIcon(icon.src) : null;
      if (image) {
        ctx.drawImage(image, sx - half, sy - half, icon.sizePx, icon.sizePx);
        continue;
      }

      ctx.fillStyle = icon.fallbackColor;
      ctx.beginPath();
      ctx.arc(sx, sy, half * 0.6, 0, Math.PI * 2);
      ctx.fill();
      if (icon.fallbackLabel) {
        ctx.fillStyle = "#0f172a";
        ctx.font = `700 ${Math.round(half * 0.8)}px sans-serif`;
        ctx.fillText(icon.fallbackLabel, sx, sy);
      }
    }
    ctx.restore();
  }

  function fillRectRegion(
    ctx: CanvasRenderingContext2D,
    project: Projector,
    cx: number,
    cz: number,
    halfX: number,
    halfZ: number,
    color: string,
  ) {
    const [ax, ay] = project(cx - halfX, cz - halfZ);
    const [bx, by] = project(cx + halfX, cz + halfZ);
    const x = Math.min(ax, bx);
    const y = Math.min(ay, by);
    const w = Math.abs(bx - ax);
    const h = Math.abs(by - ay);
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
    ctx.globalAlpha = 1;
  }

  function drawSectorRegion(
    ctx: CanvasRenderingContext2D,
    project: Projector,
    region: Extract<MechanicRegion, { kind: "sector" }>,
    color: string,
  ) {
    const steps = Math.max(
      6,
      Math.ceil(Math.abs(region.endDeg - region.startDeg) / 8),
    );
    const points: [number, number][] = [project(region.x, region.z)];
    for (let i = 0; i <= steps; i++) {
      const deg =
        region.startDeg + ((region.endDeg - region.startDeg) * i) / steps;
      const rad = (deg * Math.PI) / 180;
      points.push(
        project(
          region.x + Math.sin(rad) * region.radius,
          region.z + Math.cos(rad) * region.radius,
        ),
      );
    }

    ctx.beginPath();
    const [startX, startY] = points[0] ?? [0, 0];
    ctx.moveTo(startX, startY);
    for (const [x, y] of points.slice(1)) {
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawPolygonRegion(
    ctx: CanvasRenderingContext2D,
    project: Projector,
    region: Extract<MechanicRegion, { kind: "polygon" }>,
    color: string,
  ) {
    if (region.points.length < 3) return;

    const points = region.points.map((point) => project(point.x, point.z));
    ctx.beginPath();
    const [startX, startY] = points[0] ?? [0, 0];
    ctx.moveTo(startX, startY);
    for (const [x, y] of points.slice(1)) {
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawLineRegion(
    ctx: CanvasRenderingContext2D,
    project: Projector,
    region: Extract<MechanicRegion, { kind: "line" }>,
    color: string,
  ) {
    const [sx, sy] = project(region.x1, region.z1);
    const [ex, ey] = project(region.x2, region.z2);
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = region.widthPx ?? 2;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    if (region.label) {
      ctx.fillStyle = color;
      ctx.font = "700 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(region.label, (sx + ex) / 2, (sy + ey) / 2);
    }
    ctx.restore();
  }

  function drawRegion(
    ctx: CanvasRenderingContext2D,
    region: MechanicRegion,
    project: Projector,
    scale: number,
    ox: number,
    oy: number,
  ) {
    const color = slotColor(region.colorSlot);
    if (region.kind === "ring") {
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ox, oy, region.rOuter * scale, 0, Math.PI * 2);
      ctx.arc(ox, oy, region.rInner * scale, 0, Math.PI * 2, true);
      ctx.fill("evenodd");
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ox, oy, region.rOuter * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }

    if (region.kind === "line") {
      drawLineRegion(ctx, project, region, color);
      return;
    }

    if (region.kind === "sector") {
      drawSectorRegion(ctx, project, region, color);
      if (region.label) {
        const midDeg = (region.startDeg + region.endDeg) / 2;
        const rad = (midDeg * Math.PI) / 180;
        const [tx, ty] = project(
          region.x + Math.sin(rad) * region.radius * 0.62,
          region.z + Math.cos(rad) * region.radius * 0.62,
        );
        ctx.fillStyle = color;
        ctx.font = "700 14px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(region.label, tx, ty);
      }
      return;
    }

    if (region.kind === "polygon") {
      if (region.points.length < 3) return;
      drawPolygonRegion(ctx, project, region, color);
      if (region.label) {
        const centroid = polygonCentroid(region.points);
        const [tx, ty] = project(centroid.x, centroid.z);
        ctx.fillStyle = color;
        ctx.font = "700 14px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(region.label, tx, ty);
      }
      return;
    }

    fillRectRegion(
      ctx,
      project,
      region.x,
      region.z,
      region.halfX,
      region.halfZ,
      color,
    );
    if (region.label) {
      const [tx, ty] = project(region.x, region.z);
      ctx.fillStyle = color;
      ctx.font = "700 18px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(region.label, tx, ty);
    }
  }

  function polygonCentroid(points: { x: number; z: number }[]): {
    x: number;
    z: number;
  } {
    if (points.length === 0) return { x: 0, z: 0 };
    const sum = points.reduce(
      (acc, point) => ({ x: acc.x + point.x, z: acc.z + point.z }),
      { x: 0, z: 0 },
    );
    return {
      x: sum.x / points.length,
      z: sum.z / points.length,
    };
  }

  $effect(() => {
    const el = canvas;
    if (typeof window === "undefined" || !el) return;

    const invalidator = createFrameInvalidator(draw, browserFrameApi());
    frameInvalidator = invalidator;
    const images = Array.from({ length: 6 }, (_, index) => {
      const mark = index + 1;
      const image = new Image();
      image.onload = () => {
        teamMarkImages[mark] = image;
        invalidator.invalidate();
      };
      image.src = `/images/scene_team_mark/img_punctuate_symbol0${mark}.png`;
      return image;
    });
    const invalidateSize = () => {
      arenaCache = null;
      invalidator.invalidate();
    };
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(invalidateSize);
    resizeObserver?.observe(el);
    window.addEventListener("resize", invalidateSize);
    invalidator.invalidate();

    return () => {
      for (const image of images) image.onload = null;
      teamMarkImages.fill(null);
      for (const image of iconImages.values()) image.onload = null;
      iconImages.clear();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", invalidateSize);
      invalidator.cancel();
      if (frameInvalidator === invalidator) frameInvalidator = null;
      arenaCache = null;
    };
  });

  $effect(() => {
    void snapshot;
    void dpr;
    void aspect;
    void sceneView;
    void minimapSettings.hideNormalTeammates;
    void minimapSettings.hideAllTeammates;
    void minimapSettings.showBoss;
    void minimapSettings.showMarkers;
    void minimapSettings.showTeamMarks;
    for (const digit of MINIMAP_MARKER_DIGITS) {
      void minimapSettings.markerColors?.[`m${digit}`];
    }
    void minimapSettings.entityColors.local;
    void minimapSettings.entityColors.teammate;
    void minimapSettings.entityColors.boss;
    void minimapSettings.localRing?.enabled;
    void minimapSettings.localRing?.color;
    void minimapSettings.localRing?.width;
    void minimapSettings.localFacing?.enabled;
    void minimapSettings.deadStyle?.shape;
    void minimapSettings.deadStyle?.color;
    void minimapSettings.deadStyle?.opacity;
    void mapBackgroundOpacity;
    void minimapSettings.entitySizes?.local;
    void minimapSettings.entitySizes?.teammate;
    void minimapSettings.entitySizes?.boss;
    void minimapSettings.entitySizes?.other;
    frameInvalidator?.invalidate();
  });
</script>

<canvas
  bind:this={canvas}
  class="minimap-canvas"
  style="aspect-ratio: {aspect}"
  style:--backdrop-shadow-strength={backdropShadowStrength(
    mapBackgroundOpacity,
    DEFAULT_MINIMAP_MAP_BACKGROUND_OPACITY,
  )}
></canvas>

<style>
  .minimap-canvas {
    width: 100%;
    display: block;
    border-radius: 14px;
    box-shadow:
      0 16px 44px
        rgba(15, 23, 42, calc(0.28 * var(--backdrop-shadow-strength, 1))),
      inset 0 1px 0 rgba(248, 250, 252, 0.06);
  }
</style>
