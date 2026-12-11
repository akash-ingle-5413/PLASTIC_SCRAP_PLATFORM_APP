import { useState } from "react";
import { Button, Card, Input, Modal, Space, Table, Tag, Typography, message } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchPinRequests, resetPinForRequest } from "../../api/pinRequests.api";
import type { PinRequest } from "../../api/pinRequests.api";

const errText = (err: any) =>
  err?.response?.data?.message || err?.response?.data?.error || "Action failed. Check the backend.";

export default function PinRequestsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["admin-pin-requests"],
    queryFn: fetchPinRequests,
  });

  const [target, setTarget] = useState<PinRequest | null>(null);
  const [newPin, setNewPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ mobile: string; firm: string; pin: string } | null>(null);

  const requests = data ?? [];
  const openCount = requests.filter((r) => r.status === "open").length;

  const closeModal = () => {
    setTarget(null);
    setNewPin("");
  };

  const buildWhatsappLink = (mobile: string, pin: string) => {
  const text =
    `Hello, your PIN has been reset by the Plastic Scrap Platform admin.\n` +
    `Your temporary PIN is: ${pin}\n` +
    `Please log in with this temporary PIN. The app will then ask you to set your own new PIN.\n` +
    `Do not share this PIN with anyone.`;
  return `https://wa.me/91${mobile}?text=${encodeURIComponent(text)}`;
};

  const handleReset = async () => {
    if (!target) return;
    if (!/^\d{6}$/.test(newPin)) {
      message.error("PIN must be exactly 6 digits");
      return;
    }
    try {
      setBusy(true);
      await resetPinForRequest(target.id, newPin);
      message.success("PIN reset done. The user must set a new PIN at next login.");
      setSent({ mobile: target.mobile ?? "", firm: target.firm_name ?? "", pin: newPin });
      closeModal();
      await queryClient.invalidateQueries({ queryKey: ["admin-pin-requests"] });
      await queryClient.invalidateQueries({ queryKey: ["admin-stats"] });
    } catch (err) {
      message.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const columns: ColumnsType<PinRequest> = [
    { title: "ID", dataIndex: "id", width: 80 },
    {
      title: "Name / Firm",
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600 }}>{r.full_name}</div>
          <div style={{ color: "#888" }}>{r.firm_name}</div>
        </div>
      ),
    },
   {
  title: "Mobile",
  render: (_, r) =>
    r.mobile ? (
      <Space>
        <span>+91 {r.mobile}</span>
        <a href={`https://wa.me/91${r.mobile}`} target="_blank" rel="noreferrer">
          WhatsApp
        </a>
      </Space>
    ) : (
      "-"
    ),
},
    { title: "Requested", render: (_, r) => new Date(r.requested_at).toLocaleString() },
    {
      title: "Handled",
      render: (_, r) => (r.handled_at ? new Date(r.handled_at).toLocaleString() : "-"),
    },
    {
      title: "Status",
      render: (_, r) =>
        r.status === "open" ? <Tag color="orange">OPEN</Tag> : <Tag color="green">DONE</Tag>,
    },
    {
      title: "Actions",
      fixed: "right",
      width: 140,
      render: (_, r) =>
        r.status === "open" ? (
          <Button size="small" type="primary" onClick={() => setTarget(r)}>
            Reset PIN
          </Button>
        ) : null,
    },
  ];

  return (
    <div>
      <Space style={{ width: "100%", justifyContent: "space-between", marginBottom: 16 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          PIN Requests{openCount ? ` (${openCount} open)` : ""}
        </Typography.Title>
        <Button onClick={() => refetch()} loading={isFetching}>
          Refresh
        </Button>
      </Space>

      {isError && (
        <Typography.Text type="danger">
          Could not load PIN requests. Check that the backend is running.
        </Typography.Text>
      )}

      <Card>
        <Table
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={requests}
          scroll={{ x: 900 }}
          pagination={{ pageSize: 10 }}
        />
      </Card>

      <Modal
        title={`Reset PIN: ${target?.firm_name ?? ""}`}
        open={!!target}
        onOk={handleReset}
        onCancel={closeModal}
        okText="Reset PIN"
        confirmLoading={busy}
      >
        <p>Confirm the person by phone first, then enter a new 6 digit PIN:</p>
        <Input
          maxLength={6}
          value={newPin}
          onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
          placeholder="6 digit PIN"
        />
      </Modal>

      <Modal
  title="PIN reset done"
  open={!!sent}
  onCancel={() => setSent(null)}
  footer={[
    <Button key="close" onClick={() => setSent(null)}>
      Close
    </Button>,
    <Button
      key="wa"
      type="primary"
      style={{ background: "#25D366", borderColor: "#25D366" }}
      disabled={!sent?.mobile}
      onClick={() => {
        if (sent) window.open(buildWhatsappLink(sent.mobile, sent.pin), "_blank");
      }}
    >
      Send on WhatsApp
    </Button>,
  ]}
>
  <p>
    <b>{sent?.firm}</b> (+91 {sent?.mobile})
  </p>
  <p>
    Temporary PIN: <b>{sent?.pin}</b>
  </p>
  <p>Click "Send on WhatsApp". The message opens with the PIN already filled in. You only press send.</p>
</Modal>

    </div>
  );
}