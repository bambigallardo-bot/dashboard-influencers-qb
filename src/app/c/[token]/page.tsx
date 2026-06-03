import { notFound } from "next/navigation";

import { getCampaignByToken } from "@/lib/queries";
import Dashboard from "./Dashboard";

export const dynamic = "force-dynamic";

// Vista pública del cliente, accesible solo con el link secreto /c/<token>.
export default async function ClientCampaignPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { token } = await params;
  const { month } = await searchParams;
  const data = await getCampaignByToken(token, month ?? null);
  if (!data) notFound();
  return <Dashboard token={token} initial={data} />;
}
