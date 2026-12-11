import { useEffect, useState } from "react";
import { Button, Card, Input, Space, Switch, Table, Tag, Typography, message } from "antd";
import type { ColumnsType } from "antd/es/table";
import { ReloadOutlined, SaveOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAdminRates,
  publishAdminRates,
  toggleRateFreeAccess,
  type RateItem,
} from "../../api/rates.api";

function getRateName(item: RateItem): string {
  const parts = [item.polymer, item.product_form, item.grade].filter(Boolean);
  if (parts.length > 0) return parts.join(" - ");
  return item.name || item.item_name || item.title || `Item #${item.id}`;
}

function getCurrentRateValue(item: RateItem): string {
  const raw = item.current_rate ?? item.rate ?? item.price ?? "";
  return raw === null || raw === undefined ? "" : String(raw);
}

function getPrevRateValue(item: RateItem): string {
  const raw = item.previous_rate ?? item.prev_rate ?? "";
  return raw === null || raw === undefined || raw === "" ? "-" : String(raw);
}

function isFreeShown(item: RateItem): boolean {
  return item.show_to_free === true || item.show_to_free === 1;
}

export default function RatesPage() {
  const queryClient = useQueryClient();
  const [draftRates, setDraftRates] = useState<Record<number, string>>({});

  const { data: rates = [], isLoading, refetch } = useQuery({
    queryKey: ["admin-rates"],
    queryFn: fetchAdminRates,
  });

  useEffect(() => {
    const next: Record<number, string> = {};
    for (const row of rates) {
      next[row.id] = getCurrentRateValue(row);
    }
    setDraftRates(next);
  }, [rates]);

  const publishMutation = useMutation({
    mutationFn: () => {
      const payload = rates.map((row) => ({
        id: row.id,
        rate: String(draftRates[row.id] ?? "").trim(),
      }));
      return publishAdminRates(payload);
    },
    onSuccess: (res) => {
      message.success(res?.message || "Rates published.");
      queryClient.invalidateQueries({ queryKey: ["admin-rates"] });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data
          ?.message ||
        (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data
          ?.error ||
        "Could not publish rates.";
      message.error(msg);
    },
  });

  const freeToggleMutation = useMutation({
    mutationFn: ({ id, show }: { id: number; show: boolean }) => toggleRateFreeAccess(id, show),
    onSuccess: (res) => {
      message.success(res?.message || "Free access updated.");
      queryClient.invalidateQueries({ queryKey: ["admin-rates"] });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data
          ?.message || "Could not update free access.";
      message.error(msg);
    },
  });

  const columns: ColumnsType<RateItem> = [
    {
      title: "ID",
      dataIndex: "id",
      width: 70,
    },
    {
      title: "Material / Item",
      key: "name",
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>{getRateName(row)}</Typography.Text>
          {row.category ? <Tag>{row.category}</Tag> : null}
        </Space>
      ),
    },
    {
      title: "Unit",
      dataIndex: "unit",
      width: 90,
      render: (unit?: string) => unit || "kg",
    },
    {
      title: "Previous",
      key: "prev",
      width: 110,
      render: (_, row) => getPrevRateValue(row),
    },
    {
      title: "New Rate",
      key: "rate",
      width: 160,
      render: (_, row) => (
        <Input
          value={draftRates[row.id] ?? ""}
          onChange={(e) =>
            setDraftRates((prev) => ({
              ...prev,
              [row.id]: e.target.value,
            }))
          }
          placeholder="0.00"
        />
      ),
    },
    {
      title: "Show to Free",
      key: "show_to_free",
      width: 130,
      render: (_, row) => (
        <Switch
          checked={isFreeShown(row)}
          loading={freeToggleMutation.isPending}
          onChange={(checked) => freeToggleMutation.mutate({ id: row.id, show: checked })}
        />
      ),
    },
  ];

  return (
    <Card
      title="Daily Rates"
      extra={
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isLoading}>
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<SaveOutlined />}
            onClick={() => publishMutation.mutate()}
            loading={publishMutation.isPending}
            disabled={rates.length === 0}
          >
            Publish Rates
          </Button>
        </Space>
      }
    >
      <Table
        rowKey="id"
        loading={isLoading}
        columns={columns}
        dataSource={rates}
        pagination={false}
        size="middle"
      />
    </Card>
  );
}