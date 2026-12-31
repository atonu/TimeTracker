import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Planner from "@/components/Planner";
import { ROOM_ID_RE } from "@/lib/room";

type Props = { params: Promise<{ id: string }> };

// Same room, same privacy as the day view: only for whoever has the link.
export const metadata: Metadata = { title: "Planner", robots: { index: false, follow: false } };

export default async function PlannerPage({ params }: Props) {
  const { id } = await params;
  if (!ROOM_ID_RE.test(id)) notFound();
  return <Planner key={id} roomId={id} />;
}
