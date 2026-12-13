import { Show } from "solid-js";
import { TextAttributes } from "@opentui/core";
import { ICONS, COLORS, HEADER_GRADIENT_COLORS } from "../utils/constants.ts";
import { truncate } from "../utils/tree.ts";
import { GradientText } from "./GradientText.tsx";

type HeaderProps = {
  host: string;
  port: number;
  connected: boolean;
  targetsCount: number;
  attachedTitle: string | null;
  columns: number;
};

export function Header(props: HeaderProps) {
  const statusColor = () => (props.connected ? COLORS.green : COLORS.yellow);
  const sep = () => <span style={{ fg: COLORS.gray }}> │ </span>;

  return (
    <box height={1} flexShrink={0}>
      <text wrapMode="none">
        <GradientText text={`${ICONS.logo} TermDev`} colors={HEADER_GRADIENT_COLORS} />
        {sep()}
        <span style={{ fg: statusColor() }}>
          {props.connected ? `${ICONS.connected} connected` : `${ICONS.disconnected} waiting`}
        </span>
        {sep()}
        <span style={{ fg: COLORS.gray }}>
          {props.host}:{props.port}
        </span>
        {sep()}
        <span style={{ fg: COLORS.cyan }}>{ICONS.list} </span>
        <span style={{ fg: COLORS.cyanBright, attributes: TextAttributes.BOLD }}>
          {props.targetsCount}
        </span>
        <Show when={props.attachedTitle}>
          {sep()}
          <span style={{ fg: COLORS.green }}>
            {ICONS.plug} {truncate(props.attachedTitle ?? "", Math.max(10, props.columns - 65))}
          </span>
        </Show>
      </text>
    </box>
  );
}
