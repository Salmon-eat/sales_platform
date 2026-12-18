import { redirect } from "next/navigation";

/** The employers' queue became the staff direction of the one request queue; old bookmarks land there. */
export default function OldEmployerRequestsPage() {
  redirect("/admin/requests?direction=staff");
}
