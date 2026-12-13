import { For } from "solid-js";
import { gradientChunks } from "../utils/gradient.ts";

type GradientTextProps = {
  text: string;
  colors: readonly string[];
};

/** Renders gradient-colored spans; must be placed inside a <text>. */
export function GradientText(props: GradientTextProps) {
  return (
    <For each={gradientChunks(props.text, props.colors)}>
      {(chunk) => <span style={{ fg: chunk.color }}>{chunk.text}</span>}
    </For>
  );
}
