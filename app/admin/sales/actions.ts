"use server";
// Moving the "IDN-Sales Status" sheet into the database: an admin uploads the
// .xlsx, checks the preview and the status mapping, then applies it. Applying
// replaces every deal, so it asks for a tick when deals already exist.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { parseWorkbook } from "@/lib/sales/parse";
import { readXlsx } from "@/lib/sales/xlsx";
import { MAX_UPLOAD_MB, planImport } from "@/lib/sales/deals";
import { applyImport, countDeals, getImport, saveImport } from "@/lib/sales/store";

const back = (q: string) => redirect(`/admin/sales?${q}`);

export async function uploadSales(fd: FormData) {
  const user = await requireRole("admin");
  if (!hasDashboardDb()) return back("err=no_db");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return back("err=no_file");
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return back("err=too_big");
  if (!/\.xlsx$/i.test(file.name)) return back("err=not_xlsx");
  let data;
  try {
    data = parseWorkbook(await readXlsx(Buffer.from(await file.arrayBuffer())));
  } catch (e) {
    console.error("sales import: unreadable workbook", e);
    return back("err=unreadable");
  }
  if (data.pipelines.every((p) => p.deals.length === 0)) return back("err=empty");
  const id = await saveImport(file.name, data, user.email);
  back(`import=${id}`);
}

export async function applySales(fd: FormData) {
  const user = await requireRole("admin");
  if (!hasDashboardDb()) return back("err=no_db");
  const id = String(fd.get("import") ?? "");
  const imp = await getImport(id);
  if (!imp || imp.appliedAt) return back("err=gone");
  const mapping = Object.fromEntries([...fd.entries()]
    .filter(([k]) => k.startsWith("map:"))
    .map(([k, v]) => [k.slice(4), String(v)]));
  const plan = planImport(imp.data, mapping);
  if (plan.missing.length) return back(`import=${id}&err=unmapped`);
  if ((await countDeals()) > 0 && fd.get("confirm") !== "1") return back(`import=${id}&err=confirm`);
  await applyImport(id, plan.rows, user.email);
  revalidatePath("/sales");
  redirect("/sales?imported=1");
}
