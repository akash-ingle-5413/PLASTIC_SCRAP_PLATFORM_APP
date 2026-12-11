import { useState } from "react";
import {
  Button,
  Card,
  Input,
  Modal,
  Popconfirm,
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
  approvePlanRequest,
  fetchPlanRequests,
  fetchPlans,
  rejectPlanRequest,
  removePlan,
  restorePlan,
} from "../../api/plans.api";
import type { Plan, PlanRequest } from "../../api/plans.api";
import PlanFormModal from "./PlanFormModal";

const errText = (err: any) =>
  err?.response?.data?.message || err?.response?.data?.error || "Action failed.";

const reqColor = (s: string) => (s === "approved" ? "green" : s === "pending" ? "orange" : "red");

export default function PlansPage() {
  const queryClient = useQueryClient();

  const plansQ = useQuery({ queryKey: ["admin-plans"], queryFn: fetchPlans });
  const reqQ = useQuery({ queryKey: ["admin-plan-requests"], queryFn: fetchPlanRequests });

  const [tab, setTab] = useState("plans");
  const [formOpen, setFormOpen] = useState(false);
  const [editPlan, setEditPlan] = useState<Plan | null>(null);

  const [rejectTarget, setRejectTarget] = useState<PlanRequest | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const plans = plansQ.data?.plans ?? [];
  const features = plansQ.data?.features ?? [];
  const requests = reqQ.data ?? [];
  const pendingCount = requests.filter((r) => r.status === "pending").length;

  const refreshPlans = () => queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
  const refreshReqs = () => queryClient.invalidateQueries({ queryKey: ["admin-plan-requests"] });

  const run = async (action: () => Promise<unknown>, success: string, after: () => void) => {
    try {
      await action();
      message.success(success);
    } catch (err) {
      message.error(errText(err));
    } finally {
      after();
    }
  };

  const confirmReject = async () => {
    if (!rejectTarget) return;
    const clean = reason.trim();
    if (clean.length < 3) {
      message.error("Enter a reason of at least 3 characters.");
      return;
    }
    try {
      setBusy(true);
      await rejectPlanRequest(rejectTarget.id, clean);
      message.success("Request rejected.");
      setRejectTarget(null);
      setReason("");
      refreshReqs();
    } catch (err) {
      message.error(errText(err));
    } finally {
      setBusy(false);
    }
  };

  const planColumns: ColumnsType<Plan> = [
    {
      title: "Plan",
      render: (_, p) => (
        <div>
          <div style={{ fontWeight: 600 }}>
            {p.name} {p.isFree && <Tag>FREE</Tag>}
            {!p.isActive && <Tag color="red">REMOVED</Tag>}
          </div>
          {p.description && <div style={{ color: "#888" }}>{p.description}</div>}
        </div>
      ),
    },
    { title: "Price", render: (_, p) => `₹${p.price}` },
    { title: "Days", dataIndex: "durationDays" },
    { title: "Active users", dataIndex: "activeUsers" },
    {
      title: "Limits",
      render: (_, p) => (
        <div style={{ fontSize: 12 }}>
          <div>Offers: {p.activeOfferLimit}</div>
          <div>Photos: {p.photosPerOffer}</div>
          <div>Contacts / month: {p.contactsPerMonth}</div>
          <div>Validity: {p.offerValidityOptions}</div>
        </div>
      ),
    },
    {
      title: "Features",
      render: (_, p) => (
        <Space size={[4, 4]} wrap>
          {features
            .filter((f) => p.features?.[f.key])
            .map((f) => (
              <Tag key={f.key} color="green">
                {f.label}
              </Tag>
            ))}
        </Space>
      ),
    },
    {
      title: "Actions",
      fixed: "right",
      width: 170,
      render: (_, p) => (
        <Space size={4}>
          <Button
            size="small"
            onClick={() => {
              setEditPlan(p);
              setFormOpen(true);
            }}
          >
            Edit
          </Button>
          {!p.isFree &&
            (p.isActive ? (
              <Popconfirm
                title="Remove this plan? Current users keep it until it expires."
                onConfirm={() => run(() => removePlan(p.id), "Plan removed.", refreshPlans)}
              >
                <Button size="small" danger>
                  Remove
                </Button>
              </Popconfirm>
            ) : (
              <Button size="small" onClick={() => run(() => restorePlan(p.id), "Plan restored.", refreshPlans)}>
                Restore
              </Button>
            ))}
        </Space>
      ),
    },
  ];

  const requestColumns: ColumnsType<PlanRequest> = [
    {
      title: "User",
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600 }}>{r.firm_name || r.full_name}</div>
          <div style={{ color: "#888" }}>+91 {r.mobile}</div>
        </div>
      ),
    },
    { title: "Plan", dataIndex: "plan_name" },
    { title: "Amount", render: (_, r) => `₹${Number(r.amount)}` },
    { title: "Days", dataIndex: "duration_days" },
    {
      title: "Payment",
      render: (_, r) => (
        <div style={{ fontSize: 12 }}>
          <div>{r.payment_method || "-"}</div>
          <div style={{ color: "#888" }}>{r.payment_ref || "-"}</div>
        </div>
      ),
    },
    { title: "Requested", render: (_, r) => new Date(r.created_at).toLocaleString() },
    {
      title: "Status",
      render: (_, r) => (
        <div>
          <Tag color={reqColor(r.status)}>{r.status.toUpperCase()}</Tag>
          {r.status === "rejected" && r.review_note && (
            <div style={{ color: "#C62828", fontSize: 12 }}>{r.review_note}</div>
          )}
        </div>
      ),
    },
    {
      title: "Actions",
      fixed: "right",
      width: 170,
      render: (_, r) =>
        r.status === "pending" ? (
          <Space size={4}>
            <Popconfirm
              title="Approve and activate this plan for the user?"
              onConfirm={() =>
                run(() => approvePlanRequest(r.id), "Plan activated for the user.", refreshReqs)
              }
            >
              <Button size="small" type="primary">
                Approve
              </Button>
            </Popconfirm>
            <Button
              size="small"
              danger
              onClick={() => {
                setRejectTarget(r);
                setReason("");
              }}
            >
              Reject
            </Button>
          </Space>
        ) : null,
    },
  ];

  return (
    <div>
      <Space style={{ width: "100%", justifyContent: "space-between", marginBottom: 16 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          Plans
        </Typography.Title>
        <Space>
          <Button
            onClick={() => {
              plansQ.refetch();
              reqQ.refetch();
            }}
            loading={plansQ.isFetching || reqQ.isFetching}
          >
            Refresh
          </Button>
          {tab === "plans" && (
            <Button
              type="primary"
              onClick={() => {
                setEditPlan(null);
                setFormOpen(true);
              }}
            >
              + New plan
            </Button>
          )}
        </Space>
      </Space>

      {(plansQ.isError || reqQ.isError) && (
        <Typography.Text type="danger">Could not load data. Check that the backend is running.</Typography.Text>
      )}

      <Card>
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: "plans", label: "Plans" },
            { key: "requests", label: `Requests${pendingCount ? ` (${pendingCount})` : ""}` },
          ]}
        />
        {tab === "plans" ? (
          <Table
            rowKey="id"
            loading={plansQ.isLoading}
            columns={planColumns}
            dataSource={plans}
            scroll={{ x: 1100 }}
            pagination={false}
          />
        ) : (
          <Table
            rowKey="id"
            loading={reqQ.isLoading}
            columns={requestColumns}
            dataSource={requests}
            scroll={{ x: 1100 }}
            pagination={{ pageSize: 10 }}
          />
        )}
      </Card>

      <PlanFormModal
        open={formOpen}
        plan={editPlan}
        features={features}
        onClose={() => setFormOpen(false)}
        onSaved={refreshPlans}
      />

      <Modal
        title={`Reject request: ${rejectTarget?.plan_name ?? ""}`}
        open={!!rejectTarget}
        onOk={confirmReject}
        onCancel={() => setRejectTarget(null)}
        okText="Reject"
        okButtonProps={{ danger: true }}
        confirmLoading={busy}
      >
        <p>{rejectTarget?.firm_name || rejectTarget?.full_name}</p>
        <Input
          placeholder="Reason (min 3 characters)"
          maxLength={255}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Modal>
    </div>
  );
}