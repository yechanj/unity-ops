import { createClient } from "@/lib/supabase/server";
import { StoreManager, type StoreRow } from "./StoreManager";

export default async function StoresPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, store_code, store_name, role, active, created_at")
    .order("role")
    .order("store_code");
  return <StoreManager stores={(data ?? []) as StoreRow[]} />;
}
