import { For, Show, createMemo } from "solid-js";
import { TextAttributes } from "@opentui/core";
import type { CdpTarget } from "../types.ts";
import { ICONS, COLORS, TARGET_ICONS, TARGET_LINES_PER_ITEM } from "../utils/constants.ts";
import { truncate } from "../utils/tree.ts";

type TargetListProps = {
  targets: CdpTarget[];
  selectedIndex: number;
  attachedIndex: number | null;
  focused: boolean;
  panelInnerHeight: number;
  columns: number;
  targetScrollTop: number;
};

function getTargetIcon(type: string): string {
  return TARGET_ICONS[type] ?? TARGET_ICONS.other ?? ICONS.plug;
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

export function TargetList(props: TargetListProps) {
  const visibleTargetItems = () =>
    Math.max(1, Math.floor((props.panelInnerHeight - 1) / TARGET_LINES_PER_ITEM));

  const targetsViewport = createMemo(() => {
    const top = props.targetScrollTop;
    const slice = props.targets.slice(top, top + visibleTargetItems());
    const maxWidth = Math.max(10, Math.floor(props.columns * 0.33) - 6);
    return slice.map((t, offset) => {
      const idx = top + offset;
      const selected = idx === props.selectedIndex;
      const attached = idx === props.attachedIndex;

      const title = (t.title ?? "").trim() || "(no title)";
      const url = (t.url ?? "").trim();
      const type = (t.type ?? "").trim();
      const icon = getTargetIcon(type);

      const statusIcon = attached ? "●" : selected ? "◦" : " ";
      const line1 = `${icon} ${statusIcon} ${String(idx).padStart(2, " ")} ${title}`;
      const meta = [type, url].filter(Boolean).join(" · ");
      const line2 = `      ${meta}`;

      return {
        lines: [truncate(line1, maxWidth), truncate(line2, maxWidth)] as const,
        selected,
        attached,
        color: getTargetColor(type, selected, attached),
      };
    });
  });

  return (
    <box
      flexDirection="column"
      width="33%"
      border
      borderStyle="rounded"
      borderColor={props.focused ? COLORS.green : COLORS.gray}
      paddingX={1}
      marginRight={1}
    >
      <text wrapMode="none" attributes={TextAttributes.BOLD} fg={props.focused ? COLORS.cyan : undefined}>
        {ICONS.list} Targets{props.focused ? ` ${ICONS.star}` : ""}{" "}
        <span style={{ fg: COLORS.gray, attributes: TextAttributes.NONE }}>(↑↓ Enter)</span>
      </text>
      <Show
        when={props.targets.length > 0}
        fallback={
          <text fg={COLORS.gray}>
            {"(no targets)\nPress r to refresh"}
          </text>
        }
      >
        <For each={targetsViewport()}>
          {(item) => (
            <>
              <text
                wrapMode="none"
                fg={item.color}
                attributes={
                  item.selected ? TextAttributes.BOLD | TextAttributes.INVERSE : TextAttributes.NONE
                }
              >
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
            {Math.min(props.targetScrollTop + visibleTargetItems(), props.targets.length)}/
            {props.targets.length}
          </text>
        </Show>
      </Show>
    </box>
  );
}
