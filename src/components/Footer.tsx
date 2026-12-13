import { TextAttributes } from "@opentui/core";
import { ICONS, COLORS } from "../utils/constants.ts";
import { truncate } from "../utils/tree.ts";

type FooterProps = {
  connected: boolean;
  status: string;
  columns: number;
};

export function Footer(props: FooterProps) {
  const key = (k: string) => (
    <span style={{ fg: COLORS.blue, attributes: TextAttributes.BOLD }}>{k}</span>
  );

  return (
    <box height={1} flexShrink={0} backgroundColor={COLORS.gray}>
      <text wrapMode="none" fg={COLORS.black}>
        {" "}
        <span style={{ fg: props.connected ? COLORS.green : COLORS.yellow }}>
          {props.connected ? ICONS.connected : ICONS.disconnected}
        </span>{" "}
        {truncate(props.status, Math.max(10, props.columns - 60))}
        {" │ "}
        {key("tab")}
        {" focus "}
        {key("r")}
        {" refresh "}
        {key("c")}
        {" clear "}
        {key("q")}
        {" quit "}
      </text>
    </box>
  );
}
