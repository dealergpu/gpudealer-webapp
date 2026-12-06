import { AdminCampaignDetailClient } from "@/components/admin/AdminCampaignDetailClient";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminCampaignDetailClient id={id} />;
}
