import { useState } from "react";
import { Button, Card, Select, Space, Typography, message } from "antd";
import { DownloadOutlined } from "@ant-design/icons";
import { downloadReport } from "../../api/reports.api";
import type { ReportKind, ReportMonths } from "../../api/reports.api";

const PERIOD_OPTIONS = [
  { value: 1, label: "Last 1 month" },
  { value: 3, label: "Last 3 months" },
  { value: 6, label: "Last 6 months" },
  { value: 12, label: "Last 12 months (1 year)" },
];

function ReportCard(props: {
  title: string;
  description: string;
  kind: ReportKind;
}) {
  const [months, setMonths] = useState<ReportMonths>(1);
  const [busy, setBusy] = useState(false);

  const handleDownload = async () => {
    try {
      setBusy(true);
      await downloadReport(props.kind, months);
      message.success("Download started");
    } catch (err: any) {
      message.error(err?.message || "Could not download the report.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={props.title} style={{ marginBottom: 16 }}>
      <Typography.Paragraph type="secondary">{props.description}</Typography.Paragraph>
      <Space wrap>
        <Select
          style={{ width: 220 }}
          value={months}
          options={PERIOD_OPTIONS}
          onChange={(v) => setMonths(v as ReportMonths)}
        />
        <Button type="primary" icon={<DownloadOutlined />} loading={busy} onClick={handleDownload}>
          Download Excel
        </Button>
      </Space>
    </Card>
  );
}

export default function ReportsPage() {
  return (
    <div>
      <Typography.Title level={3}>Reports</Typography.Title>

      <ReportCard
        kind="business"
        title="Business Report"
        description="One Excel file with sheets: Summary, New Users, Plan Requests, Offers, Ads, Rate History and Complaints."
      />

      <ReportCard
        kind="audit-log"
        title="Audit Log Export (for programmers)"
        description="A separate Excel file of every admin action (who did what, and when). Use it to trace problems. It is not part of the business report."
      />
    </div>
  );
}