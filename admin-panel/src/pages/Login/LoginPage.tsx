import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Button, Card, Form, Input, Typography, message } from "antd";
import { LockOutlined, MailOutlined } from "@ant-design/icons";
import { useAuth } from "../../auth/AuthContext";

export default function LoginPage() {
  const { login, isLoggedIn } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);

  if (isLoggedIn) return <Navigate to="/" replace />;

  const onFinish = async (values: { email: string; pin: string }) => {
    setLoading(true);
    try {
      await login(values.email, values.pin);
      navigate("/", { replace: true });
    } catch (err: any) {
      message.error(
        err.response?.data?.message ||
          "Cannot reach the backend. Check that the server is running."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#f0f2f5",
      }}
    >
      <Card style={{ width: 380 }}>
        <div style={{ textAlign: "center", marginBottom: 12 }}>
          <img
            src="/scrapwala-logo.png"
            alt="ScrapWala"
            style={{
              width: 80,
              height: 80,
              borderRadius: "50%",
              objectFit: "contain",
            }}
          />
        </div>
        <Typography.Title level={3} style={{ textAlign: "center", marginTop: 0 }}>
          ScrapWala Admin Login
        </Typography.Title>
        <Form layout="vertical" onFinish={onFinish}>
          <Form.Item
            name="email"
            label="Email Address"
            rules={[
              { required: true, message: "Email is required" },
              { type: "email", message: "Enter a valid email" },
            ]}
          >
            <Input prefix={<MailOutlined />} placeholder="admin@example.com" />
          </Form.Item>
          <Form.Item
            name="pin"
            label="PIN"
            rules={[{ required: true, message: "PIN is required" }]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder="PIN" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>
            Login
          </Button>
        </Form>
      </Card>
    </div>
  );
}