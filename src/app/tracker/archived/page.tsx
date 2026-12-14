import { TrackerFeed } from "@/components/tracker/tracker-feed";

export const metadata = {
  title: "Archived Jobs — Tracker",
};

export default function TrackerArchivedPage() {
  return <TrackerFeed filterStatuses={["ARCHIVED"]} />;
}
