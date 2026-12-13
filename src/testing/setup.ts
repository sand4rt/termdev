import { afterAll } from "bun:test";
import { closeBrowser } from "./harness.tsx";

afterAll(closeBrowser);
