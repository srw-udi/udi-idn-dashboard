// /sales/tabs moved into the Sales settings page.
import { redirect } from "next/navigation";

export default function OldSalesTabs() {
  redirect("/sales/settings");
}
