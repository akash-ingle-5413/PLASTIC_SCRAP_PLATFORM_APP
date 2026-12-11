import { useNavigate, useParams } from "react-router-dom";
import {
  Button,
  Card,
  Descriptions,
  Space,
  Spin,
  Tag,
  Typography,
} from "antd";
import { ArrowLeftOutlined, ReloadOutlined } from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { fetchSubscriberById } from "../../api/subscribers.api";
import StatusTag from "../../components/StatusTag";

export default function SubscriberDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const numericId = Number(id);

  const { data: subscriber, isLoading, isError, refetch } = useQuery({
    queryKey: ["subscriber-details", numericId],
    queryFn: () => fetchSubscriberById(numericId),
    enabled: Number.isInteger(numericId) && numericId > 0,
  });

  const isPlanActive =
    !!subscriber?.plan_expires_at &&
    new Date(subscriber.plan_expires_at).getTime() > Date.now();

  return (
    <div>
      <Space style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate("/subscribers")}>
          Back to Subscribers
        </Button>
        <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isLoading}>
          Refresh
        </Button>
      </Space>

      <Card title={subscriber ? `Subscriber #${subscriber.id} — ${subscriber.firm_name}` : "Subscriber Details"}>
        <Spin spinning={isLoading}>
          {!Number.isInteger(numericId) || numericId <= 0 ? (
            <Typography.Text type="danger">Invalid subscriber ID.</Typography.Text>
          ) : isError ? (
            <Typography.Text type="danger">
              Could not load subscriber details. Check that the backend is running.
            </Typography.Text>
          ) : !subscriber ? (
            <Typography.Text>Subscriber not found.</Typography.Text>
          ) : (
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="ID">{subscriber.id}</Descriptions.Item>
             <Descriptions.Item label="Full Name">{subscriber.full_name}</Descriptions.Item>
             <Descriptions.Item label="Firm Name">{subscriber.firm_name}</Descriptions.Item>
              <Descriptions.Item label="Mobile">{subscriber.mobile}</Descriptions.Item>
              <Descriptions.Item label="Email">{subscriber.email || "-"}</Descriptions.Item>
              <Descriptions.Item label="Business Type">{subscriber.business_type}</Descriptions.Item>
              <Descriptions.Item label="Location">
                {subscriber.city}, {subscriber.state}
              </Descriptions.Item>
              <Descriptions.Item label="Account Status">
                {subscriber.account_status === "blocked" ? (
                  <Tag color="red">BLOCKED</Tag>
                ) : (
                  <StatusTag value="ACTIVE" />
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Block Reason">
                {subscriber.block_reason || "-"}
              </Descriptions.Item>
              <Descriptions.Item label="Verification Status">
                {subscriber.verification_status === "approved" ? (
                  <StatusTag value="VERIFIED" />
                ) : subscriber.verification_status === "pending" ? (
                  <Tag color="orange">PENDING</Tag>
                ) : (
                  <StatusTag value="UNVERIFIED" />
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Plan Status">
                <StatusTag value={isPlanActive ? "PRO" : "FREE"} />
              </Descriptions.Item>
              <Descriptions.Item label="Plan Expiry">
                {subscriber.plan_expires_at
                  ? `${new Date(subscriber.plan_expires_at).toLocaleString()} (${isPlanActive ? "Active" : "Expired"})`
                  : "-"}
              </Descriptions.Item>
              <Descriptions.Item label="Must Change PIN">
                {subscriber.must_change_pin ? (
                  <Tag color="orange">YES (Temporary PIN)</Tag>
                ) : (
                  <Tag color="default">NO</Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Active Session">
                {subscriber.active_device_id ? (
                  <Tag color="green">Logged in (Active device)</Tag>
                ) : (
                  <Tag color="default">No active session</Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Terms Accepted At">
                {subscriber.terms_accepted_at
                  ? new Date(subscriber.terms_accepted_at).toLocaleString()
                  : "-"}
              </Descriptions.Item>
              <Descriptions.Item label="Joined At">
                {subscriber.created_at
                  ? new Date(subscriber.created_at).toLocaleString()
                  : "-"}
              </Descriptions.Item>
            </Descriptions>
          )}
        </Spin>
      </Card>
    </div>
  );
}