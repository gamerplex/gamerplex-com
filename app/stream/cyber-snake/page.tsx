import type { Metadata } from "next";
import StreamView from "./StreamView";

export const metadata: Metadata = {
  title: "Cyber Snake Stream (Beta) — Gamerplex",
  description: "A bot plays Cyber Snake. You drop walls, speed it up and flip its controls.",
};

export default function Page() {
  return <StreamView />;
}
