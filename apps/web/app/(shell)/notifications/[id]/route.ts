// Opens a notification: marks it read for the signed-in user, then goes to its link (KER-REQ-179).
import { listInbox, markNotificationsRead } from "@qms/kernel";
import { redirect } from "next/navigation";
import { asUser, currentUser } from "../../../../lib/server";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }): Promise<never> {
  const { id } = await params;
  const user = await currentUser();
  const link = await asUser(user, async (c) => {
    const item = (await listInbox(c, user.userId)).find((n) => n.id === id);
    if (item === undefined) return "/notifications";
    await markNotificationsRead(c, user.userId, [id]);
    return item.link.startsWith("/") ? item.link : "/notifications";
  });
  redirect(link);
}
