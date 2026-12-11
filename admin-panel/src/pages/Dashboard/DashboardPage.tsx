import { Alert, Button, Card, Col, Row, Space, Spin, Statistic, Typography } from "antd";
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  KeyOutlined,
  StopOutlined,
  TeamOutlined,
  UserAddOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { useQuery } from "@tanstack/react-query";
import { fetchStats } from "../../api/dashboard.api";

export default function DashboardPage() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["admin-stats"],
    queryFn: fetchStats,
  });

  const cards = [
    { title: "Total Subscribers", value: data?.totalSubscribers, icon: <TeamOutlined />, color: "#1B7F4B" },
    { title: "New This Week", value: data?.newThisWeek, icon: <UserAddOutlined />, color: "#1D4ED8" },
    { title: "Free Users", value: data?.freeUsers, icon: <UserOutlined />, color: "#374151" },
    { title: "Verified", value: data?.verified, icon: <CheckCircleOutlined />, color: "#1B7F4B" },
    { title: "Verification Pending", value: data?.verificationPending, icon: <ClockCircleOutlined />, color: "#EA580C" },
    { title: "Open PIN Requests", value: data?.openPinRequests, icon: <KeyOutlined />, color: "#7C3AED" },
    { title: "Blocked", value: data?.blocked, icon: <StopOutlined />, color: "#C62828" },
  ];

  return (
    <div>
      <Space style={{ width: "100%", justifyContent: "space-between", marginBottom: 16 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          Dashboard
        </Typography.Title>
        <Button onClick={() => refetch()} loading={isFetching}>
          Refresh
        </Button>
      </Space>

      {isError && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Could not load the numbers. Check that the backend is running."
        />
      )}

      <Spin spinning={isLoading}>
        <Row gutter={[16, 16]}>
          {cards.map((c) => (
            <Col key={c.title} xs={24} sm={12} lg={8} xl={6}>
              <Card>
                <Statistic
                  title={c.title}
                  value={data ? c.value ?? 0 : "-"}
                  prefix={<span style={{ color: c.color }}>{c.icon}</span>}
                  valueStyle={{ color: c.color }}
                />
              </Card>
            </Col>
          ))}
        </Row>
      </Spin>
    </div>
  );
}