import { useState } from "react";
import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  approveAd,
  deleteAd,
  fetchAds,
  postOwnAd,
  rejectAd,
  stopAd,
} from "../../api/banners.api";
import type { Ad } from "../../api/banners.api";

const THEMES = [
  { value: "green", label: "Green", color: "#1B7F4B" },
  { value: "blue", label: "Blue", color: "#1D4ED8" },
  { value: "orange", label: "Orange", color: "#EA580C" },
  { value: "dark", label: "Dark", color: "#1F2937" },
  { value: "purple", label: "Purple", color: "#7C3AED" },
];

const themeOptions = THEMES.map((t) => ({
  value: t.value,
  label: (
    <span>
      <span
        style={{
          display: "inline-block",
          width: 12,
          height: 12,
          borderRadius: 6,
          background: t.color,
          marginRight: 8,
        }}
      />
      {t.label}
    </span>
  ),
}));

const unitOptions = [
  { value: "hour", label: "Hours" },
  { value: "day", label: "Days" },
  { value: "week", label: "Weeks" },
];

const statusColor = (s: string) =>
  s === "live" ? "green" : s === "pending" ? "orange" : s === "ended" ? "default" : "red";

const errText = (err: any) =>
  err?.response?.data?.message || err?.response?.data?.error || "Action failed.";

export default function BannersPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["admin-ads"],
    queryFn: fetchAds,
  });

  const [tab, setTab] = useState("pending");
  const [busy, setBusy] = useState(false);

  // Approve popup
  const [approveTarget, setApproveTarget] = useState<Ad | null>(null);
  const [durValue, setDurValue] = useState<number>(3);
  const [durUnit, setDurUnit] = useState("day");
  const [theme, setTheme] = useState("green");

  // Reject / delete popup
  const [reasonTarget, setReasonTarget] = useState<{ ad: Ad; mode: "reject" | "delete" } | null>(null);
  const [reason, setReason] = useState("");

  // Admin's own ad
  const [formOpen, setFormOpen] = useState(false);
  const [form] = Form.useForm();

  const ads = data ?? [];
  const pendingCount = ads.filter((a) => a.status === "pending").length;
  const shown = ads.filter((a) =>
    tab === "pending" ? a.status === "pending" : tab === "live" ? a.display_status === "live" : true
  );

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-ads"] });

  const confirmApprove = async () => {
    if (!approveTarget) return;
    try {
      setBusy(true);
      await approveAd(approveTarget.id, { durationValue: durValue, durationUnit: durUnit, theme });
      message.success("Ad approved and live on Home.");
      setApproveTarget(null);
      refresh();
    } catch (err) {
      message.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmReason = async () => {
    if (!reasonTarget) return;
    const clean = reason.trim();
    if (clean.length < 3) {
      message.error("Enter a reason of at least 3 characters.");
      return;
    }
    try {
      setBusy(true);
      if (reasonTarget.mode === "reject") await rejectAd(reasonTarget.ad.id, clean);
      else await deleteAd(reasonTarget.ad.id, clean);
      message.success(reasonTarget.mode === "reject" ? "Ad rejected." : "Ad deleted.");
      setReasonTarget(null);
      setReason("");
      refresh();
    } catch (err) {
      message.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const onStop = async (ad: Ad) => {
    try {
      await stopAd(ad.id);
      message.success("Ad stopped.");
      refresh();
    } catch (err) {
      message.error(errText(err));
    }
  };

  const openForm = () => {
    form.resetFields();
    form.setFieldsValue({
      adType: "sell",
      unit: "kg",
      negotiable: false,
      durationValue: 3,
      durationUnit: "day",
      theme: "green",
    });
    setFormOpen(true);
  };

  const submitOwnAd = async () => {
    try {
      const v = await form.validateFields();
      setBusy(true);
      await postOwnAd({
        product: v.product,
        adType: v.adType,
        quantity: String(v.quantity),
        unit: v.unit,
        negotiable: v.negotiable,
        price: v.negotiable ? "" : String(v.price ?? ""),
        company: v.company,
        city: v.city ?? "",
        message: v.message ?? "",
        contact: v.contact,
        durationValue: v.durationValue,
        durationUnit: v.durationUnit,
        theme: v.theme,
      });
      message.success("Your ad is live.");
      setFormOpen(false);
      refresh();
    } catch (err: any) {
      if (err?.errorFields) return; // form validation, shown inline
      message.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const columns: ColumnsType<Ad> = [
    {
      title: "Product",
      render: (_, a) => (
        <div>
          <div style={{ fontWeight: 600 }}>{a.product}</div>
          <div style={{ color: "#888" }}>{a.ad_type.toUpperCase()}</div>
        </div>
      ),
    },
    {
      title: "Quantity / Price",
      render: (_, a) =>
        `${Number(a.quantity)} ${a.unit} · ${
          a.negotiable ? "Negotiable" : `₹${Number(a.price)} / ${a.unit}`
        }`,
    },
    {
      title: "Company",
      render: (_, a) => (
        <div>
          <div>{a.company}</div>
          <div style={{ color: "#888" }}>{a.city || "-"}</div>
        </div>
      ),
    },
    { title: "Contact", dataIndex: "contact" },
    {
      title: "Posted by",
      render: (_, a) =>
        a.is_admin_ad ? "Admin" : `${a.firm_name || a.full_name || "user"} (+91 ${a.user_mobile ?? ""})`,
    },
    {
      title: "Status",
      render: (_, a) => (
        <div>
          <Tag color={statusColor(a.display_status)}>{a.display_status.toUpperCase()}</Tag>
          {a.status === "rejected" && a.reject_reason && (
            <div style={{ color: "#C62828", fontSize: 12 }}>{a.reject_reason}</div>
          )}
          {a.status === "deleted" && a.delete_reason && (
            <div style={{ color: "#C62828", fontSize: 12 }}>{a.delete_reason}</div>
          )}
        </div>
      ),
    },
    {
      title: "Dates",
      render: (_, a) => (
        <div style={{ fontSize: 12 }}>
          <div>Submitted: {new Date(a.created_at).toLocaleString()}</div>
          {a.ends_at && a.status !== "pending" && (
            <div>
              {a.display_status === "live" ? "Ends" : "Ended"}: {new Date(a.ends_at).toLocaleString()}
            </div>
          )}
        </div>
      ),
    },
    {
      title: "Actions",
      fixed: "right",
      width: 230,
      render: (_, a) => (
        <Space wrap size={4}>
          {a.status === "pending" && (
            <>
              <Button
                size="small"
                type="primary"
                onClick={() => {
                  setApproveTarget(a);
                  setDurValue(3);
                  setDurUnit("day");
                  setTheme("green");
                }}
              >
                Approve
              </Button>
              <Button size="small" danger onClick={() => { setReasonTarget({ ad: a, mode: "reject" }); setReason(""); }}>
                Reject
              </Button>
            </>
          )}
          {a.display_status === "live" && (
            <Popconfirm title="Stop this ad now?" onConfirm={() => onStop(a)}>
              <Button size="small">Stop</Button>
            </Popconfirm>
          )}
          {a.status !== "deleted" && (
            <Button size="small" danger onClick={() => { setReasonTarget({ ad: a, mode: "delete" }); setReason(""); }}>
              Delete
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space style={{ width: "100%", justifyContent: "space-between", marginBottom: 16 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          Ads
        </Typography.Title>
        <Space>
          <Button onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>
          <Button type="primary" onClick={openForm}>
            + Post my ad
          </Button>
        </Space>
      </Space>

      {isError && (
        <Typography.Text type="danger">
          Could not load ads. Check that the backend is running.
        </Typography.Text>
      )}

      <Card>
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: "pending", label: `Pending${pendingCount ? ` (${pendingCount})` : ""}` },
            { key: "live", label: "Live" },
            { key: "all", label: "All" },
          ]}
        />
        <Table
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={shown}
          scroll={{ x: 1300 }}
          pagination={{ pageSize: 10 }}
        />
      </Card>

      {/* Approve */}
      <Modal
        title={`Approve ad: ${approveTarget?.product ?? ""}`}
        open={!!approveTarget}
        onOk={confirmApprove}
        onCancel={() => setApproveTarget(null)}
        okText="Approve & go live"
        confirmLoading={busy}
      >
        <p>Run for:</p>
        <Space.Compact style={{ width: "100%" }}>
          <InputNumber min={1} max={999} value={durValue} onChange={(v) => setDurValue(v ?? 1)} style={{ width: "50%" }} />
          <Select value={durUnit} onChange={setDurUnit} options={unitOptions} style={{ width: "50%" }} />
        </Space.Compact>
        <p style={{ marginTop: 16 }}>Colour theme:</p>
        <Select value={theme} onChange={setTheme} options={themeOptions} style={{ width: "100%" }} />
      </Modal>

      {/* Reject / Delete */}
      <Modal
        title={reasonTarget?.mode === "reject" ? "Reject ad" : "Delete ad"}
        open={!!reasonTarget}
        onOk={confirmReason}
        onCancel={() => setReasonTarget(null)}
        okText={reasonTarget?.mode === "reject" ? "Reject" : "Delete"}
        okButtonProps={{ danger: true }}
        confirmLoading={busy}
      >
        <p>{reasonTarget?.ad.product}</p>
        <Input
          placeholder="Reason (min 3 characters)"
          maxLength={255}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Modal>

      {/* Admin's own ad */}
      <Modal
        title="Post my ad"
        open={formOpen}
        onOk={submitOwnAd}
        onCancel={() => setFormOpen(false)}
        okText="Post and go live"
        confirmLoading={busy}
        width={560}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="product" label="Product" rules={[{ required: true, message: "Enter the product" }]}>
            <Input maxLength={60} placeholder="HDPE Regrind" />
          </Form.Item>
          <Form.Item name="adType" label="Type">
            <Radio.Group>
              <Radio.Button value="sell">SELL</Radio.Button>
              <Radio.Button value="buy">BUY</Radio.Button>
            </Radio.Group>
          </Form.Item>
          <Space align="start" style={{ width: "100%" }}>
            <Form.Item name="quantity" label="Quantity" rules={[{ required: true, message: "Required" }]}>
              <InputNumber min={0} style={{ width: 160 }} />
            </Form.Item>
            <Form.Item name="unit" label="Unit">
              <Select style={{ width: 110 }} options={[{ value: "kg", label: "kg" }, { value: "tonne", label: "tonne" }]} />
            </Form.Item>
          </Space>
          <Form.Item name="negotiable" label="Price">
            <Radio.Group>
              <Radio value={false}>Fixed price</Radio>
              <Radio value={true}>Negotiable</Radio>
            </Radio.Group>
          </Form.Item>
          <Form.Item noStyle shouldUpdate={(a, b) => a.negotiable !== b.negotiable}>
            {({ getFieldValue }) =>
              !getFieldValue("negotiable") && (
                <Form.Item name="price" label="Price per unit (₹)" rules={[{ required: true, message: "Enter the price" }]}>
                  <InputNumber min={0} style={{ width: 160 }} />
                </Form.Item>
              )
            }
          </Form.Item>
          <Form.Item name="company" label="Company name" rules={[{ required: true, message: "Enter the company" }]}>
            <Input maxLength={60} />
          </Form.Item>
          <Form.Item name="city" label="City (optional)">
            <Input maxLength={40} />
          </Form.Item>
          <Form.Item name="message" label="Message (optional, up to 150 characters)">
            <Input maxLength={150} />
          </Form.Item>
          <Form.Item
            name="contact"
            label="Contact number (10 digits)"
            rules={[{ required: true, pattern: /^\d{10}$/, message: "Enter a 10 digit number" }]}
          >
            <Input maxLength={10} />
          </Form.Item>
          <Space align="start">
            <Form.Item name="durationValue" label="Run for">
              <InputNumber min={1} max={999} style={{ width: 100 }} />
            </Form.Item>
            <Form.Item name="durationUnit" label=" ">
              <Select style={{ width: 110 }} options={unitOptions} />
            </Form.Item>
            <Form.Item name="theme" label="Colour theme">
              <Select style={{ width: 150 }} options={themeOptions} />
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </div>
  );
}