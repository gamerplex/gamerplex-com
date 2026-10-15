import type { Metadata } from "next";

import LinkView from "./LinkView";

export const metadata: Metadata = {
  title: "Link a device — Gamerplex",
  description: "Approve a Gamerplex sign-in on your desktop app.",
  robots: { index: false, follow: false },
};

export default async function LinkPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[]; then?: string | string[] }>;
}) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  return <LinkView initialCode={one(sp.code).slice(0, 20)} resumeDesktop={one(sp.then) === "desktop"} />;
}
