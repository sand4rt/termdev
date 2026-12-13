import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";

// The page the React inspector test inspects. Built with Bun.build at test time.
function Header({ title }) {
  return h("h1", null, title);
}

function Cart({ items }) {
  return h("p", { id: "cart" }, `${items} items`);
}

function App() {
  const [items, setItems] = useState(1);
  return h(
    "main",
    null,
    h(Header, { title: "Shop" }),
    h(Cart, { items }),
    h("button", { id: "add", onClick: () => setItems((n) => n + 1) }, "Add"),
  );
}

createRoot(document.getElementById("root")).render(h(App));
