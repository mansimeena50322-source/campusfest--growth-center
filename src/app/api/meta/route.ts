import { db, ensureReady } from "@/lib/db";
import { handle } from "@/lib/http";
import { DATE_MAX, DATE_MIN, DEFAULT_AS_OF, TEAM } from "@/lib/constants";
import { providerInfo } from "@/lib/copilot/llm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return handle(async () => {
    await ensureReady();
    const sql = db();
    const [event] = await sql`select * from raw_event limit 1`;
    const campaigns = await sql`select sponsor_campaign_id, campaign_name, channel, channel_group, owner_name from v_campaigns order by sponsor_campaign_id`;
    const brands = await sql`select brand_id, brand_name, industry from v_brands order by brand_name`;
    const resetProtected = Boolean(process.env.RESET_PASSCODE);
    return { event, campaigns, brands, team: TEAM, default_as_of: DEFAULT_AS_OF, date_min: DATE_MIN, date_max: DATE_MAX,
             copilot: providerInfo(), reset_protected: resetProtected };
  });
}
