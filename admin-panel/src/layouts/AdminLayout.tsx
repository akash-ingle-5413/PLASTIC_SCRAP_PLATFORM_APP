import { useState } from "react";
import { Button, Drawer, Grid, Layout, Menu, Typography } from "antd";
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
  FileExcelOutlined,
  LogoutOutlined,
  MenuOutlined,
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
  const screens = Grid.useBreakpoint();
  const isSmall = screens.lg === false; // phones and tablets
  const [drawerOpen, setDrawerOpen] = useState(false);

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
    const sideContent = (
    <>
      <div
        style={{
          color: "#fff",
          padding: 16,
          fontSize: 18,
          fontWeight: 600,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
        }}
      >
        <img
          src="/scrapwala-logo.png"
          alt="ScrapWala"
          style={{
            width: 34,
            height: 34,
            borderRadius: "50%",
            background: "#fff",
            objectFit: "contain",
          }}
        />
        <span>ScrapWala Admin</span>
      </div>
      <Menu
        theme="dark"
        mode="inline"
        selectedKeys={[selectedKey]}
        items={menuItems}
        onClick={({ key }) => {
          navigate(key);
          setDrawerOpen(false);
        }}
      />
    </>
  );

  return (
    <Layout style={{ minHeight: "100vh" }}>
      {!isSmall && (
        <Sider width={230} theme="dark">
          {sideContent}
        </Sider>
      )}

      <Drawer
        placement="left"
        width={230}
        closable={false}
        open={isSmall && drawerOpen}
        onClose={() => setDrawerOpen(false)}
        styles={{ body: { padding: 0, background: "#001529" } }}
      >
        {sideContent}
      </Drawer>

      <Layout>
        <Header
          style={{
            background: "#fff",
            display: "flex",
            justifyContent: isSmall ? "space-between" : "flex-end",
            alignItems: "center",
            gap: 12,
            padding: isSmall ? "0 12px" : "0 24px",
          }}
        >
          {isSmall && (
            <Button icon={<MenuOutlined />} onClick={() => setDrawerOpen(true)} />
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {screens.sm !== false && <Typography.Text>{admin?.email}</Typography.Text>}
            <Button icon={<LogoutOutlined />} onClick={handleLogout}>
              Logout
            </Button>
          </div>
        </Header>
        <Content style={{ margin: isSmall ? 12 : 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
