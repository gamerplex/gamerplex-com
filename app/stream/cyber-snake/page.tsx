import type { Metadata } from "next";
import QRCode from "qrcode";
import StreamView from "./StreamView";

// The Flipcash stream group ($0.01 of GAME to join), created by the Gamerplex account.
const CHAT_URL = "https://app.flipcash.com/chat/1be1c3c9-802e-8514-bee4-c1e610e30b70";

export const metadata: Metadata = {
  title: "Cyber Snake Stream (Beta) — Gamerplex",
  description: "A bot plays Cyber Snake. You drop walls, speed it up and flip its controls.",
};

export default async function Page() {
  const qr = await QRCode.toDataURL(CHAT_URL, { margin: 1, width: 440 });
  return <StreamView chatUrl={CHAT_URL} qr={qr} />;
}
