import api from "./axios";

export type ReportKind = "business" | "audit-log";
export type ReportMonths = 1 | 3 | 6 | 12;

export async function downloadReport(kind: ReportKind, months: ReportMonths) {
  try {
    const res = await api.get(`/admin/reports/${kind}`, {
      params: { months },
      responseType: "blob",
    });

    const stamp = new Date().toISOString().slice(0, 10);
    const name =
      kind === "business"
        ? `business-report-${months}-months-${stamp}.xlsx`
        : `audit-log-${months}-months-${stamp}.xlsx`;

    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err: any) {
    // Errors also come back as a blob, so read the message out of it
    const data = err?.response?.data;
    if (data instanceof Blob) {
      try {
        const parsed = JSON.parse(await data.text());
        throw new Error(parsed.message || "Could not download the report.");
      } catch (inner: any) {
        throw new Error(inner?.message || "Could not download the report.");
      }
    }
    throw err;
  }
}