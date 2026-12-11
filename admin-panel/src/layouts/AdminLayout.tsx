import { Button, Layout, Menu, Typography } from "antd";
import {
  DashboardOutlined,
  TeamOutlined,
  KeyOutlined,
  ShoppingOutlined,
  WarningOutlined,
  LineChartOutlined,
  CrownOutlined,
  PictureOutlined,
  ReadOutlined,
  // UnorderedListOutlined,
  FileExcelOutlined,
  // AuditOutlined,
  LogoutOutlined,
} from "@ant-design/icons";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import useIdleLogout from "../auth/useIdleLogout";

const { Sider, Header, Content } = Layout;

const menuItems = [
  { key: "/", icon: <DashboardOutlined />, label: "Dashboard" },
  { key: "/subscribers", icon: <TeamOutlined />, label: "Subscribers" },
    { key: "/pin-requests", icon: <KeyOutlined />, label: "PIN Requests" },
  { key: "/offers", icon: <ShoppingOutlined />, label: "Offers" },
  { key: "/complaints", icon: <WarningOutlined />, label: "Complaints" },
  { key: "/rates", icon: <LineChartOutlined />, label: "Daily Rates" },
  { key: "/plans", icon: <CrownOutlined />, label: "Plans" },
    { key: "/news", icon: <ReadOutlined />, label: "News" },
  { key: "/banners", icon: <PictureOutlined />, label: "Ads" },
  // { key: "/lists", icon: <UnorderedListOutlined />, label: "Lists" },
  { key: "/reports", icon: <FileExcelOutlined />, label: "Reports" },
  // { key: "/audit-log", icon: <AuditOutlined />, label: "Audit Log" },
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { admin, logout } = useAuth();

  useIdleLogout(async () => {
    await logout();
    navigate("/login", { replace: true });
  }, 15);

  const selectedKey =
    menuItems
      .map((m) => m.key)
      .filter((k) => k !== "/")
      .find((k) => location.pathname.startsWith(k)) || "/";

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider width={230} theme="dark">
        <div
          style={{
            color: "#fff",
            padding: 16,
            fontSize: 18,
            fontWeight: 600,
            textAlign: "center",
          }}
        >
          Plastic Scrap Admin
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: "#fff",
            display: "flex",
            justifyContent: "flex-end",
            alignItems: "center",
            gap: 16,
            padding: "0 24px",
          }}
        >
          <Typography.Text>{admin?.email}</Typography.Text>
          <Button icon={<LogoutOutlined />} onClick={handleLogout}>
            Logout
          </Button>
        </Header>
        <Content style={{ margin: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}