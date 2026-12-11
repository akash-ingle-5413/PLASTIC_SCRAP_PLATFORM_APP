import { useState } from "react";
import {
  Button,
  Card,
  Input,
  Modal,
  Popconfirm,
  Segmented,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { DeleteOutlined, ReloadOutlined, UndoOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAdminOffers,
  removeAdminOffer,
  restoreAdminOffer,
  type AdminOfferRow,
  type OfferFilterStatus,
} from "../../api/offers.api";

function getDisplayStatus(row: AdminOfferRow): string {
  return row.display_status || row.status;
}

function renderStatusTag(status: string) {
  if (status === "active") return <Tag color="green">Active</Tag>;
  if (status === "expired") return <Tag color="orange">Expired</Tag>;
  if (status === "removed") return <Tag color="red">Removed</Tag>;
  return <Tag>{status}</Tag>;
}

export default function OffersPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<OfferFilterStatus>("all");
  const [searchText, setSearchText] = useState("");
  const [removeTarget, setRemoveTarget] = useState<AdminOfferRow | null>(null);
  const [reason, setReason] = useState("");

  const { data: offers = [], isLoading, refetch } = useQuery({
    queryKey: ["admin-offers", statusFilter, searchText],
    queryFn: () => fetchAdminOffers({ status: statusFilter, search: searchText }),
  });

  const removeMutation = useMutation({
    mutationFn: ({ id, reasonText }: { id: number; reasonText: string }) =>
      removeAdminOffer(id, reasonText),
    onSuccess: (res) => {
      message.success(res?.message || "Offer removed.");
      setRemoveTarget(null);
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["admin-offers"] });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data
          ?.message || "Could not remove offer.";
      message.error(msg);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: number) => restoreAdminOffer(id),
    onSuccess: (res) => {
      message.success(res?.message || "Offer restored.");
      queryClient.invalidateQueries({ queryKey: ["admin-offers"] });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data
          ?.message || "Could not restore offer.";
      message.error(msg);
    },
  });

  const handleConfirmRemove = () => {
    if (!removeTarget) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3 || trimmed.length > 255) {
      message.error("Enter a reason of 3 to 255 characters.");
      return;
    }
    removeMutation.mutate({ id: removeTarget.id, reasonText: trimmed });
  };

  const columns: ColumnsType<AdminOfferRow> = [
    {
      title: "ID",
      dataIndex: "id",
      width: 65,
    },
    {
      title: "Type",
      dataIndex: "offer_type",
      width: 80,
      render: (t: string) => (
        <Tag color={t === "sell" ? "blue" : "purple"}>{String(t).toUpperCase()}</Tag>
      ),
    },
    {
      title: "Material",
      key: "material",
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>
            {[r.polymer, r.product_form, r.grade].filter(Boolean).join(" · ")}
          </Typography.Text>
          <Typography.Text type="secondary">
            {r.city}, {r.state}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Qty & Price",
      key: "qty_price",
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Typography.Text>
            {r.quantity} {r.unit}
          </Typography.Text>
          <Typography.Text type="secondary">
            {r.negotiable
              ? "Negotiable"
              : r.price_per_kg !== null
                ? `₹${r.price_per_kg}/kg`
                : "-"}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Poster",
      key: "poster",
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Typography.Text>{r.firm_name}</Typography.Text>
          <Typography.Text type="secondary">
            {r.full_name} · {r.mobile}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "Status",
      key: "status",
      width: 140,
      render: (_, r) => {
        const st = getDisplayStatus(r);
        return (
          <Space direction="vertical" size={2}>
            {renderStatusTag(st)}
            {r.remove_reason ? (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {r.remove_reason}
              </Typography.Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: "Action",
      key: "action",
      width: 120,
      render: (_, r) => {
        const st = getDisplayStatus(r);
        if (st === "removed") {
          return (
            <Popconfirm
              title="Restore this offer?"
              onConfirm={() => restoreMutation.mutate(r.id)}
              okText="Restore"
              cancelText="Cancel"
            >
              <Button
                size="small"
                icon={<UndoOutlined />}
                loading={restoreMutation.isPending}
              >
                Restore
              </Button>
            </Popconfirm>
          );
        }
        return (
          <Button
            danger
            size="small"
            icon={<DeleteOutlined />}
            onClick={() => {
              setRemoveTarget(r);
              setReason("");
            }}
          >
            Remove
          </Button>
        );
      },
    },
  ];

  return (
    <Card
      title="Offers"
      extra={
        <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isLoading}>
          Refresh
        </Button>
      }
    >
      <Space wrap style={{ marginBottom: 16 }}>
        <Segmented<OfferFilterStatus>
          value={statusFilter}
          onChange={(val) => setStatusFilter(val)}
          options={[
            { label: "All", value: "all" },
            { label: "Active", value: "active" },
            { label: "Expired", value: "expired" },
            { label: "Removed", value: "removed" },
          ]}
        />
        <Input.Search
          allowClear
          placeholder="Search polymer, city, firm, mobile"
          style={{ width: 280 }}
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          onSearch={(val) => setSearchText(val)}
        />
      </Space>

      <Table
        rowKey="id"
        loading={isLoading}
        columns={columns}
        dataSource={offers}
        pagination={{ pageSize: 20 }}
        size="middle"
      />

      <Modal
        title={removeTarget ? `Remove Offer #${removeTarget.id}` : "Remove Offer"}
        open={!!removeTarget}
        onCancel={() => {
          setRemoveTarget(null);
          setReason("");
        }}
        onOk={handleConfirmRemove}
        okText="Remove Offer"
        okButtonProps={{ danger: true, loading: removeMutation.isPending }}
      >
        <Typography.Paragraph style={{ marginBottom: 8 }}>
          Enter a reason (3 to 255 characters):
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          maxLength={255}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for removing this offer"
        />
      </Modal>
    </Card>
  );
}