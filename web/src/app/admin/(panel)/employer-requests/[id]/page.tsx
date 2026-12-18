import { notFound, redirect } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

/** Letters sent before the move link here: the request kept its number in the one queue. */
export default async function OldEmployerRequestPage({ params }: Props) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  redirect(`/admin/requests/${id}`);
}
