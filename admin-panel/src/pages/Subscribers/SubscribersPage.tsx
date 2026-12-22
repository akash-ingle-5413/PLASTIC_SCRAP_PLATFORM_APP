import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Card,
  Descriptions,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  approveVerification,
  blockSubscriber,
  fetchSubscribers,
  fetchVerification,
  givePlanDays,
  rejectVerification,
  unblockSubscriber,
} from "../../api/subscribers.api";
import type { Subscriber } from "../../api/subscribers.api";
import StatusTag from "../../components/StatusTag";
import { fetchPlans } from "../../api/plans.api";

const errText = (err: any) =>
  err?.response?.data?.message || err?.response?.data?.error || "Action failed. Check the backend.";

const isPaid = (u: Subscriber) =>
  !!u.plan_expires_at && new Date(u.plan_expires_at).getTime() > Date.now();

export default function SubscribersPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string | undefined>();

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["subscribers", debouncedSearch],
    queryFn: () => fetchSubscribers(debouncedSearch),
  });

  const [extendUser, setExtendUser] = useState<Subscriber | null>(null);
  const [days, setDays] = useState<number>(30);

  const [planId, setPlanId] = useState<number | undefined>();
const plansQ = useQuery({ queryKey: ["admin-plans"], queryFn: fetchPlans });
const paidPlans = (plansQ.data?.plans ?? []).filter((p) => !p.isFree && p.isActive);

const openExtend = (u: Subscriber) => {
  const pick = paidPlans.find((p) => p.name === u.plan_name) ?? paidPlans[0];
  setPlanId(pick?.id);
  setDays(Math.min(pick?.durationDays ?? 30, 365));
  setExtendUser(u);
};

  const [blockUser, setBlockUser] = useState<Subscriber | null>(null);
  const [blockReason, setBlockReason] = useState("");

  const [verifyUser, setVerifyUser] = useState<Subscriber | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const [busy, setBusy] = useState(false);

  const verifyQ = useQuery({
    queryKey: ["subscriber-verification", verifyUser?.id],
    queryFn: () => fetchVerification(verifyUser!.id),
    enabled: !!verifyUser,
  });
  const vr = verifyQ.data ?? null;

  const users = data ?? [];

  const filtered = useMemo(() => {
    return users.filter((u) => {
      const matchPlan =
        !planFilter || (planFilter === "PRO" ? isPaid(u) : !isPaid(u));
      const matchStatus =
        !statusFilter ||
        (statusFilter === "ACTIVE" ? u.account_status === "active" : u.account_status === "blocked");
      return matchPlan && matchStatus;
    });
  }, [users, planFilter, statusFilter]);

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["subscribers"] });
    await queryClient.invalidateQueries({ queryKey: ["admin-stats"] });
  };

  // Runs one admin action, shows the result, and refreshes the table
  const runAction = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      message.success(success);
      await refreshAll();
    } catch (err) {
      message.error(errText(err));
    }
  };

 const handleExtend = async () => {
  if (!extendUser) return;
  if (!planId) {
    message.error("Choose a plan");
    return;
  }
  const planName = paidPlans.find((p) => p.id === planId)?.name ?? "Plan";
  await runAction(
    () => givePlanDays(extendUser.id, days, planId),
    `${planName} given for ${days} days`
  );
  setExtendUser(null);
  setDays(30);
  setPlanId(undefined);
};

  const handleBlock = async () => {
    if (!blockUser) return;
    const clean = blockReason.trim();
    if (clean.length < 3) {
      message.error("Enter a reason of at least 3 characters");
      return;
    }
    await runAction(() => blockSubscriber(blockUser.id, clean), "Account blocked");
    setBlockUser(null);
    setBlockReason("");
  };

  const closeVerify = () => {
    setVerifyUser(null);
    setRejectOpen(false);
    setRejectReason("");
  };

  const handleApprove = async () => {
    if (!vr) return;
    try {
      setBusy(true);
      await approveVerification(vr.id);
      message.success("Verification approved");
      await refreshAll();
      closeVerify();
    } catch (err) {
      message.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!vr) return;
    const clean = rejectReason.trim();
    if (clean.length < 3) {
      message.error("Enter a reason of at least 3 characters");
      return;
    }
    try {
      setBusy(true);
      await rejectVerification(vr.id, clean);
      message.success("Verification rejected");
      await refreshAll();
      closeVerify();
    } catch (err) {
      message.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const columns: ColumnsType<Subscriber> = [
    { title: "ID", dataIndex: "id", width: 90 },
    {
      title: "Name / Firm",
      render: (_, u) => (
        <div>
          <div style={{ fontWeight: 600 }}>{u.full_name}</div>
          <div style={{ color: "#888" }}>{u.firm_name}</div>
        </div>
      ),
    },
    { title: "Mobile", dataIndex: "mobile" },
    { title: "Type", dataIndex: "business_type" },
    {
      title: "Location",
      render: (_, u) => `${u.city}, ${u.state}`,
    },
    {
      title: "Plan",
      render: (_, u) => (
        <div>
          <StatusTag value={isPaid(u) ? "PRO" : "FREE"} />
          {isPaid(u) && u.plan_name && (
            <div style={{ color: "#888", fontSize: 12 }}>{u.plan_name}</div>
          )}
        </div>
      ),
    },
    {
      title: "Plan Expiry",
      render: (_, u) => (isPaid(u) ? new Date(u.plan_expires_at!).toLocaleDateString() : "-"),
    },
    {
      title: "Verified",
      render: (_, u) =>
        u.verification_status === "approved" ? (
          <StatusTag value="VERIFIED" />
        ) : u.verification_status === "pending" ? (
          <Tag color="orange">PENDING</Tag>
        ) : (
          <StatusTag value="UNVERIFIED" />
        ),
    },
    {
      title: "Status",
      render: (_, u) =>
        u.account_status === "blocked" ? <Tag color="red">BLOCKED</Tag> : <StatusTag value="ACTIVE" />,
    },
    {
      title: "Actions",
      fixed: "right",
      width: 330,
      render: (_, u) => (
        <Space wrap size={4}>
          <Button size="small" onClick={() => navigate(`/subscribers/${u.id}`)}>
           View
          </Button>
          <Button size="small" type="primary" onClick={() => openExtend(u)}>
            Extend Pro
          </Button>

          {isPaid(u) && (
            <Popconfirm
              title="Remove the plan and move this user to FREE?"
              onConfirm={() => runAction(() => givePlanDays(u.id, 0), "Downgraded to FREE")}
            >
              <Button size="small">Downgrade</Button>
            </Popconfirm>
          )}

          <Button size="small" onClick={() => setVerifyUser(u)}>
            {u.verification_status === "approved" ? "Verification" : "Verify"}
          </Button>

          {u.account_status === "blocked" ? (
            <Popconfirm
              title="Restore this account?"
              onConfirm={() => runAction(() => unblockSubscriber(u.id), "Account restored")}
            >
              <Button size="small">Restore</Button>
            </Popconfirm>
          ) : (
            <Button size="small" danger onClick={() => setBlockUser(u)}>
              Remove
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Typography.Title level={3}>Subscribers</Typography.Title>

      <Card style={{ marginBottom: 16 }}>
        <Space wrap>
          <Input.Search
            placeholder="Search name, firm or mobile"
            allowClear
            style={{ width: 280 }}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            placeholder="Plan"
            allowClear
            style={{ width: 130 }}
            onChange={setPlanFilter}
            options={[
              { value: "FREE", label: "Free" },
              { value: "PRO", label: "Pro" },
            ]}
          />
          <Select
            placeholder="Status"
            allowClear
            style={{ width: 130 }}
            onChange={setStatusFilter}
            options={[
              { value: "ACTIVE", label: "Active" },
              { value: "BLOCKED", label: "Blocked" },
            ]}
          />
          <Button onClick={() => refetch()}>Refresh</Button>
        </Space>
      </Card>

      {isError && (
        <Typography.Text type="danger">
          Could not load users. Check that the backend is running.
        </Typography.Text>
      )}

      <Table
        rowKey="id"
        loading={isLoading}
        columns={columns}
        dataSource={filtered}
        scroll={{ x: 1400 }}
        pagination={{ pageSize: 10 }}
      />

      {/* Give / extend plan */}
<Modal
  title={`Give plan: ${extendUser?.firm_name ?? ""}`}
  open={!!extendUser}
  onOk={handleExtend}
  onCancel={() => setExtendUser(null)}
  okText="Give plan"
>
  <p>Plan:</p>
  {paidPlans.length === 0 ? (
    <p>No paid plan is available. Create one on the Plans page first.</p>
  ) : (
    <Select
      value={planId}
      onChange={(v) => {
        setPlanId(v);
        const p = paidPlans.find((x) => x.id === v);
        if (p) setDays(Math.min(p.durationDays, 365));
      }}
      options={paidPlans.map((p) => ({ value: p.id, label: p.name }))}
      style={{ width: "100%", marginBottom: 12 }}
    />
  )}
  <p>Number of days to add (1 to 365):</p>
  <InputNumber
    min={1}
    max={365}
    value={days}
    onChange={(v) => setDays(v ?? 30)}
    style={{ width: "100%" }}
  />
</Modal>

      {/* Remove (block) with reason */}
      <Modal
        title={`Remove account: ${blockUser?.firm_name ?? ""}`}
        open={!!blockUser}
        onOk={handleBlock}
        onCancel={() => {
          setBlockUser(null);
          setBlockReason("");
        }}
        okText="Remove"
        okButtonProps={{ danger: true }}
      >
        <p>The user loses access at once. Enter a reason (3 to 255 characters):</p>
        <Input
          maxLength={255}
          value={blockReason}
          onChange={(e) => setBlockReason(e.target.value)}
          placeholder="Reason"
        />
      </Modal>

      {/* Verification details */}
      <Modal
        title={`Verification: ${verifyUser?.firm_name ?? ""}`}
        open={!!verifyUser}
        onCancel={closeVerify}
        width={560}
        footer={[
          <Button key="close" onClick={closeVerify}>
            Close
          </Button>,
          ...(vr && vr.status === "pending"
            ? [
                <Button key="reject" danger onClick={() => setRejectOpen(true)}>
                  Reject
                </Button>,
                <Button key="approve" type="primary" loading={busy} onClick={handleApprove}>
                  Approve
                </Button>,
              ]
            : []),
        ]}
      >
        <Spin spinning={verifyQ.isLoading}>
          {verifyQ.isError ? (
            <Typography.Text type="danger">Could not load verification details.</Typography.Text>
          ) : !vr && !verifyQ.isLoading ? (
            <Typography.Text>This user has not submitted verification details.</Typography.Text>
          ) : vr ? (
            <Descriptions
              column={1}
              bordered
              size="small"
              items={[
                { key: "gstin", label: "GSTIN", children: vr.gstin || "-" },
                { key: "pan", label: "PAN", children: vr.pan },
                { key: "address", label: "Address", children: vr.address },
                { key: "pin", label: "Pin code", children: vr.pin_code },
                {
                  key: "status",
                  label: "Status",
                  children: (
                    <Tag color={vr.status === "approved" ? "green" : vr.status === "pending" ? "orange" : "red"}>
                      {vr.status.toUpperCase()}
                    </Tag>
                  ),
                },
                {
                  key: "submitted",
                  label: "Submitted",
                  children: new Date(vr.submitted_at).toLocaleString(),
                },
                ...(vr.status === "rejected" && vr.rejection_reason
                  ? [{ key: "reason", label: "Rejection reason", children: vr.rejection_reason }]
                  : []),
              ]}
            />
          ) : null}
        </Spin>
      </Modal>

      {/* Reject verification reason */}
      <Modal
        title="Reject verification"
        open={rejectOpen}
        onOk={handleReject}
        onCancel={() => {
          setRejectOpen(false);
          setRejectReason("");
        }}
        okText="Reject"
        okButtonProps={{ danger: true }}
        confirmLoading={busy}
      >
        <Input
          maxLength={255}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="Reason (min 3 characters)"
        />
      </Modal>
    </div>
  );
}