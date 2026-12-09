import { useMemo, useState } from "react";
import {
  Button,
  Card,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Typography,
  message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  downgradeUser,
  extendPro,
  fetchDashboard,
  resetUserPin,
  toggleUserStatus,
  toggleVerify,
} from "../../api/users.api";
import StatusTag from "../../components/StatusTag";
import type { PlatformUser } from "../../types/user";

export default function SubscribersPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["dashboard"],
    queryFn: fetchDashboard,
  });

  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string | undefined>();

  const [extendUser, setExtendUser] = useState<PlatformUser | null>(null);
  const [days, setDays] = useState<number>(30);

  const [pinUser, setPinUser] = useState<PlatformUser | null>(null);
  const [newPin, setNewPin] = useState("");

  const users = data?.users ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchSearch =
        !q ||
        u.fullName.toLowerCase().includes(q) ||
        u.firmName.toLowerCase().includes(q) ||
        u.mobile.includes(q);
      const matchPlan = !planFilter || u.plan === planFilter;
      const matchStatus = !statusFilter || u.status === statusFilter;
      return matchSearch && matchPlan && matchStatus;
    });
  }, [users, search, planFilter, statusFilter]);

  // Runs one admin action, shows the result, and refreshes the table
  const runAction = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      message.success(success);
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err: any) {
      message.error(
        err.response?.data?.error ||
          err.response?.data?.message ||
          "Action failed. Check the backend."
      );
    }
  };

  const handleExtend = async () => {
    if (!extendUser) return;
    await runAction(
      () => extendPro(extendUser.id, days),
      `Pro extended by ${days} days`
    );
    setExtendUser(null);
    setDays(30);
  };

  const handleResetPin = async () => {
    if (!pinUser) return;
    if (!/^\d{6}$/.test(newPin)) {
      message.error("PIN must be exactly 6 digits");
      return;
    }
    await runAction(() => resetUserPin(pinUser.id, newPin), "PIN reset done");
    setPinUser(null);
    setNewPin("");
  };

  const columns: ColumnsType<PlatformUser> = [
    { title: "ID", dataIndex: "id", width: 90 },
    {
      title: "Name / Firm",
      render: (_, u) => (
        <div>
          <div style={{ fontWeight: 600 }}>{u.fullName}</div>
          <div style={{ color: "#888" }}>{u.firmName}</div>
        </div>
      ),
    },
    { title: "Mobile", dataIndex: "mobile" },
    { title: "Type", dataIndex: "role" },
    {
      title: "Location",
      render: (_, u) => `${u.city}, ${u.state}`,
    },
    {
      title: "Plan",
      render: (_, u) => <StatusTag value={u.plan} />,
    },
    {
      title: "Pro Expiry",
      dataIndex: "proExpiresAt",
      render: (v) => v || "-",
    },
    {
      title: "Verified",
      render: (_, u) => (
        <StatusTag value={u.verified ? "VERIFIED" : "UNVERIFIED"} />
      ),
    },
    {
      title: "Status",
      render: (_, u) => <StatusTag value={u.status} />,
    },
    {
      title: "Actions",
      fixed: "right",
      width: 360,
      render: (_, u) => (
        <Space wrap size={4}>
          <Button size="small" type="primary" onClick={() => setExtendUser(u)}>
            Extend Pro
          </Button>

          {u.plan === "PRO" && (
            <Popconfirm
              title="Downgrade this user to FREE?"
              onConfirm={() =>
                runAction(() => downgradeUser(u.id), "Downgraded to FREE")
              }
            >
              <Button size="small">Downgrade</Button>
            </Popconfirm>
          )}

          <Popconfirm
            title={u.verified ? "Revoke Verified badge?" : "Approve Verified badge?"}
            onConfirm={() =>
              runAction(
                () => toggleVerify(u.id),
                u.verified ? "Verified badge revoked" : "Verified badge approved"
              )
            }
          >
            <Button size="small">{u.verified ? "Unverify" : "Verify"}</Button>
          </Popconfirm>

          <Button size="small" onClick={() => setPinUser(u)}>
            Reset PIN
          </Button>

          <Popconfirm
            title={
              u.status === "ACTIVE"
                ? "Remove this account? The user loses access."
                : "Restore this account?"
            }
            onConfirm={() =>
              runAction(
                () => toggleUserStatus(u.id),
                u.status === "ACTIVE" ? "Account removed" : "Account restored"
              )
            }
          >
            <Button size="small" danger={u.status === "ACTIVE"}>
              {u.status === "ACTIVE" ? "Remove" : "Restore"}
            </Button>
          </Popconfirm>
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
              { value: "REMOVED", label: "Removed" },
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

      <Modal
        title={`Extend Pro: ${extendUser?.firmName ?? ""}`}
        open={!!extendUser}
        onOk={handleExtend}
        onCancel={() => setExtendUser(null)}
        okText="Extend"
      >
        <p>Number of days to add:</p>
        <InputNumber
          min={1}
          max={3650}
          value={days}
          onChange={(v) => setDays(v ?? 30)}
          style={{ width: "100%" }}
        />
      </Modal>

      <Modal
        title={`Reset PIN: ${pinUser?.firmName ?? ""}`}
        open={!!pinUser}
        onOk={handleResetPin}
        onCancel={() => {
          setPinUser(null);
          setNewPin("");
        }}
        okText="Reset PIN"
      >
        <p>Confirm the person by phone first, then enter a new 6 digit PIN:</p>
        <Input
          maxLength={6}
          value={newPin}
          onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
          placeholder="6 digit PIN"
        />
      </Modal>
    </div>
  );
}