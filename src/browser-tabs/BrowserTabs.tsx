import { For, Show, createMemo } from "solid-js";
import { TextAttributes } from "@opentui/core";
import type { CdpTarget } from "./tabs.ts";
import {
  ICONS,
  COLORS,
  SITE_ICONS,
  TARGET_ICONS,
} from "../theme.ts";
import { truncate } from "../tree.ts";
import { matchSiteIcon } from "./site-icons.ts";

export const TARGET_LINES_PER_ITEM = 2;

type BrowserTabsProps = {
  targets: CdpTarget[];
  selectedIndex: number;
  attachedIndex: number | null;
  focused: boolean;
  panelInnerHeight: number;
  columns: number;
  targetScrollTop: number;
};

const SITE_ICON_TYPES = new Set(["page", "iframe", "webview"]);

function getTargetIcon(type: string, url: string): { glyph: string; color?: string } {
  const site = SITE_ICON_TYPES.has(type) ? matchSiteIcon(SITE_ICONS, url) : undefined;
  if (site) return { glyph: site.glyph, color: site.color };
  return { glyph: TARGET_ICONS[type] ?? TARGET_ICONS.other ?? ICONS.plug };
}

function getTargetColor(
  type: string,
  selected: boolean,
  attached: boolean,
): string | undefined {
  if (attached) return COLORS.green;
  if (selected) return COLORS.cyan;
  switch (type) {
    case "page":
      return COLORS.white;
    case "service_worker":
      return COLORS.yellow;
    case "background_page":
      return COLORS.magenta;
    case "iframe":
      return COLORS.blue;
    default:
      return undefined;
  }
}

export function BrowserTabs(props: BrowserTabsProps) {
  const visibleTargetItems = () =>
    Math.max(
      1,
      Math.floor((props.panelInnerHeight - 1) / TARGET_LINES_PER_ITEM),
    );

  const sidebarWidth = () => Math.floor(props.columns * 0.33);

  const targetsViewport = createMemo(() => {
    const top = props.targetScrollTop;
    const slice = props.targets.slice(top, top + visibleTargetItems());
    const maxWidth = Math.max(10, sidebarWidth() - 1);
    return slice.map((t, offset) => {
      const idx = top + offset;
      const selected = idx === props.selectedIndex;
      const attached = idx === props.attachedIndex;

      const title = (t.title ?? "").trim() || "(no title)";
      const url = (t.url ?? "").trim();
      const type = (t.type ?? "").trim();
      const icon = getTargetIcon(type, url);

      const statusIcon = attached ? "● " : selected ? "◦ " : "";
      const idxWidth = String(Math.max(0, props.targets.length - 1)).length;
      const line1 = `${icon.glyph} ${String(idx).padStart(idxWidth, " ")} ${statusIcon}${title}`;
      const meta = [type, url].filter(Boolean).join(" · ");
      const line2 = `${" ".repeat(idxWidth + 3)}${meta}`;

      const first = truncate(line1, maxWidth);
      const hasIcon = first.startsWith(icon.glyph);
      return {
        icon: hasIcon ? icon.glyph : "",
        iconColor: icon.color,
        lines: [hasIcon ? first.slice(icon.glyph.length) : first, truncate(line2, maxWidth)] as const,
        selected,
        attached,
        color: getTargetColor(type, selected, attached),
      };
    });
  });

  return (
    <box
      flexDirection="column"
      width={sidebarWidth()}
      border={["right"]}
      borderColor={COLORS.border}
    >
      <Show
        when={props.targets.length > 0}
        fallback={
          <text fg={COLORS.gray}>{"(no targets)\nPress r to refresh"}</text>
        }
      >
        <For each={targetsViewport()}>
          {(item) => (
            <>
              <text
                wrapMode="none"
                fg={item.color}
                bg={item.selected ? COLORS.cursorLine : undefined}
                attributes={item.selected ? TextAttributes.BOLD : TextAttributes.NONE}
              >
                <span style={{ fg: item.iconColor ?? item.color }}>{item.icon}</span>
                {item.lines[0]}
              </text>
              <text
                wrapMode="none"
                fg={item.attached ? COLORS.green : undefined}
                attributes={TextAttributes.DIM}
              >
                {item.lines[1]}
              </text>
            </>
          )}
        </For>
        <Show when={props.targets.length > visibleTargetItems()}>
          <text wrapMode="none" fg={COLORS.gray}>
            {ICONS.bullet} {props.targetScrollTop + 1}-
            {Math.min(
              props.targetScrollTop + visibleTargetItems(),
              props.targets.length,
            )}
            /{props.targets.length}
          </text>
        </Show>
      </Show>
    </box>
  );
}
