import { createSignal } from "solid-js";
import { definePlugin } from "webdevtools/plugin";

// A minimal plugin: one custom panel, a footer status item, a dialog and a sidebar view.
export default definePlugin({
  id: "hello",
  apiVersion: 1,
  activate(host) {
    const [count, setCount] = createSignal(0);

    host.panels.register({
      id: "main",
      title: "Hello",
      key: "h",
      hints: ["+ count", "o dialog"],
      view: (props) => (
        <box flexDirection="column" flexGrow={1}>
          <text>Hello from a plugin: {count()}</text>
          <text fg="#768390">{props.focused ? "(focused)" : "(press tab to focus)"}</text>
        </box>
      ),
      onKey: (_key, input) => {
        if (input === "+") {
          setCount((c) => c + 1);
          host.status.set(`hello x${count()}`);
          return true;
        }
        if (input === "o") {
          void host.dialogs
            .open({
              title: "Hello dialog",
              lines: ["Do you like plugins?"],
              actions: [{ key: "y", label: "yes", value: "yes" }],
            })
            .then((answer) => host.log(`[hello] dialog answer: ${answer ?? "dismissed"}`));
          return true;
        }
        return false;
      },
    });

    host.sidebar.register({
      id: "notes",
      title: "Hello notes",
      view: () => <text>Notes from the hello plugin</text>,
    });
  },
});
