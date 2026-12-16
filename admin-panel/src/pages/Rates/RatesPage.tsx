import { useEffect, useState } from "react";
import {
  Button, Card, Form, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag, Typography, message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined, SaveOutlined } from "@ant-design/icons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchAdminRates,
  publishAdminRates,
  toggleRateFreeAccess,
  createRateItem,
  updateRateItem,
  deleteRateItem,
  type RateItem,
} from "../../api/rates.api";

function getRateName(item: RateItem): string {
const parts = [item.polymer, item.product_form, item.grade].filter((p) => p && p !== "-");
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
  const errText = (err: any) =>
  err?.response?.data?.message || err?.response?.data?.error || "Action failed.";
  return item.show_to_free === true || item.show_to_free === 1;
}

export default function RatesPage() {
  const queryClient = useQueryClient();
  const [draftRates, setDraftRates] = useState<Record<number, string>>({});
  const [form] = Form.useForm();
const [modalOpen, setModalOpen] = useState(false);
const [editing, setEditing] = useState<RateItem | null>(null);
const [saving, setSaving] = useState(false);
const lockName = !!editing && editing.category !== "other";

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
  
 const openAdd = () => {
  setEditing(null);
  form.resetFields();
  form.setFieldsValue({ unit: "kg", showToFree: false });
  setModalOpen(true);
};

const openEdit = (row: RateItem) => {
  setEditing(row);
  form.setFieldsValue({
    name: row.category === "other" ? row.polymer : getRateName(row),
    unit: row.unit || "kg",
    rate: getCurrentRateValue(row),
    showToFree: isFreeShown(row),
  });
  setModalOpen(true);
};

const handleSave = async () => {
  try {
    const v = await form.validateFields();
    setSaving(true);
    const payload = {
      name: String(v.name ?? "").trim(),
      unit: v.unit,
      rate: String(v.rate ?? "").trim(),
      showToFree: !!v.showToFree,
    };
    const res = editing
      ? await updateRateItem(editing.id, payload)
      : await createRateItem(payload);
    message.success(res?.message || "Saved.");
    setModalOpen(false);
    queryClient.invalidateQueries({ queryKey: ["admin-rates"] });
  } catch (err: any) {
    if (err?.errorFields) return;
    message.error(errText(err));
  } finally {
    setSaving(false);
  }
};

const handleDelete = async (row: RateItem) => {
  try {
    const res = await deleteRateItem(row.id);
    message.success(res?.message || "Deleted.");
    queryClient.invalidateQueries({ queryKey: ["admin-rates"] });
  } catch (err) {
    message.error(errText(err));
  }
};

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

        {
      title: "Actions",
      key: "actions",
      width: 190,
      render: (_, row) => (
        <Space>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(row)}>
            Edit
          </Button>
          <Popconfirm
            title="Delete this rate?"
            description="Its rate history will be deleted too."
            okText="Delete"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleDelete(row)}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <Card
      title="Daily Rates"
      extra={
        <Space>
        <Button icon={<PlusOutlined />} onClick={openAdd}>
  Add Product
</Button>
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

            <Modal
        title={editing ? "Edit rate item" : "Add product rate"}
        open={modalOpen}
        onOk={handleSave}
        onCancel={() => setModalOpen(false)}
        okText="Save"
        confirmLoading={saving}
        forceRender
      >
        <Form form={form} layout="vertical">
          <Form.Item
            label="Product name"
            name="name"
            rules={
              lockName
                ? []
                : [
                    { required: true, message: "Enter the product name" },
                    { min: 2, max: 30, message: "2 to 30 characters" },
                  ]
            }
            extra={lockName ? "The name of a plastic item cannot be changed." : undefined}
          >
            <Input disabled={lockName} placeholder="e.g., Iron scrap" />
          </Form.Item>
          <Form.Item label="Unit" name="unit">
            <Select
              disabled={lockName}
              options={[
                { value: "kg", label: "kg" },
                { value: "tonne", label: "tonne" },
              ]}
            />
          </Form.Item>
          <Form.Item label="Rate (optional)" name="rate">
            <Input placeholder="e.g., 45.50" />
          </Form.Item>
          <Form.Item label="Show to Free users" name="showToFree" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>

    </Card>
  );
}