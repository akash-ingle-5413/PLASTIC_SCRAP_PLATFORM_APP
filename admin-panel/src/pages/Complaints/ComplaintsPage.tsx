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
import { ReloadOutlined } from "@ant-design/icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchComplaints,
  resolveComplaint,
  editComplaintReply,
  deleteComplaint,
  type AdminComplaint,
  type ComplaintFilter,
} from "../../api/complaints.api";



const errText = (err: any) =>
  err?.response?.data?.message || err?.response?.data?.error || "Action failed. Check the backend.";

export default function ComplaintsPage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<ComplaintFilter>("open");
  const [target, setTarget] = useState<AdminComplaint | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  const { data = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["admin-complaints", filter],
    queryFn: () => fetchComplaints(filter),
  });

  const closeModal = () => {
    setTarget(null);
    setReply("");
  };

  const handleResolve = async () => {
    if (!target) return;
    const clean = reply.trim();
    if (clean.length < 3 || clean.length > 500) {
      message.error("Enter a reply of 3 to 500 characters.");
      return;
    }
    try {
      setBusy(true);
       const editing = target.status === "resolved";
      await (editing ? editComplaintReply(target.id, clean) : resolveComplaint(target.id, clean));
       message.success(editing ? "Reply updated" : "Complaint resolved");
      closeModal();
      await queryClient.invalidateQueries({ queryKey: ["admin-complaints"] });
    } catch (err) {
      message.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
  try {
    await deleteComplaint(id);
    message.success("Complaint deleted");
    await queryClient.invalidateQueries({ queryKey: ["admin-complaints"] });
  } catch (err) {
    message.error(errText(err));
  }
};

  const columns: ColumnsType<AdminComplaint> = [
    { title: "ID", dataIndex: "id", width: 70 },
    {
      title: "User",
      render: (_, c) => (
        <div>
          <div style={{ fontWeight: 600 }}>{c.firm_name}</div>
          <div style={{ color: "#888" }}>
            {c.full_name} · {c.mobile}
          </div>
        </div>
      ),
    },
    {
      title: "Complaint",
      dataIndex: "message",
      render: (text: string) => <div style={{ maxWidth: 360, whiteSpace: "pre-wrap" }}>{text}</div>,
    },
    {
      title: "Status",
      width: 110,
      render: (_, c) =>
        c.status === "open" ? <Tag color="orange">OPEN</Tag> : <Tag color="green">RESOLVED</Tag>,
    },
    {
      title: "Admin reply",
      render: (_, c) =>
        c.admin_reply ? (
          <div style={{ maxWidth: 300, whiteSpace: "pre-wrap" }}>
            {c.admin_reply}
            <div style={{ color: "#888", fontSize: 12 }}>by {c.resolved_by}</div>
          </div>
        ) : (
          "-"
        ),
    },
    {
      title: "Sent",
      width: 170,
      render: (_, c) => new Date(c.created_at).toLocaleString(),
    },
{
  title: "Action",
  width: 210,
  fixed: "right",
  render: (_, c) => (
    <Space size={4}>
      {c.status === "open" ? (
        <Button size="small" type="primary" onClick={() => setTarget(c)}>
          Reply
        </Button>
      ) : (
        <Button
          size="small"
          onClick={() => {
            setTarget(c);
            setReply(c.admin_reply ?? "");
          }}
        >
          Edit reply
        </Button>
      )}
      <Popconfirm
        title="Delete this complaint permanently?"
        okText="Delete"
        okButtonProps={{ danger: true }}
        onConfirm={() => handleDelete(c.id)}
      >
        <Button size="small" danger>
          Delete
        </Button>
      </Popconfirm>
    </Space>
  ),
},
  ];

  return (
    <Card
      title="Complaints"
      extra={
        <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isLoading}>
          Refresh
        </Button>
      }
    >
      <Space style={{ marginBottom: 16 }}>
        <Segmented<ComplaintFilter>
          value={filter}
          onChange={(v) => setFilter(v)}
          options={[
            { label: "Open", value: "open" },
            { label: "Resolved", value: "resolved" },
            { label: "All", value: "all" },
          ]}
        />
      </Space>

      {isError && (
        <Typography.Text type="danger">
          Could not load complaints. Check that the backend is running.
        </Typography.Text>
      )}

      <Table
        rowKey="id"
        loading={isLoading}
        columns={columns}
        dataSource={data}
        scroll={{ x: 1100 }}
        pagination={{ pageSize: 10 }}
      />

      <Modal
        title={
  target
    ? target.status === "resolved"
      ? `Edit reply for complaint #${target.id}`
      : `Reply to complaint #${target.id}`
    : "Reply"
}
        open={!!target}
        onOk={handleResolve}
        onCancel={closeModal}
        okText={target?.status === "resolved" ? "Save reply" : "Send reply & resolve"}
        confirmLoading={busy}
      >
        {target && (
          <Typography.Paragraph style={{ whiteSpace: "pre-wrap" }}>
            <b>{target.firm_name}:</b> {target.message}
          </Typography.Paragraph>
        )}
        <Input.TextArea
          rows={4}
          maxLength={500}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Write your reply (3 to 500 characters)"
        />
      </Modal>
    </Card>
  );
}