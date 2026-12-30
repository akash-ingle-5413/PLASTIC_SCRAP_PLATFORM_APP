// import { useState } from "react";
// import { Navigate, useNavigate } from "react-router-dom";
// import { Button, Card, Form, Input, Typography, message } from "antd";
// import { LockOutlined, MailOutlined } from "@ant-design/icons";
// import { useAuth } from "../../auth/AuthContext";

// export default function LoginPage() {
//   const { login, isLoggedIn } = useAuth();
//   const navigate = useNavigate();
//   const [loading, setLoading] = useState(false);

//   if (isLoggedIn) return <Navigate to="/" replace />;

//   const onFinish = async (values: { email: string; pin: string }) => {
//     setLoading(true);
//     try {
//       await login(values.email, values.pin);
//       navigate("/", { replace: true });
//     } catch (err: any) {
//       message.error(
//         err.response?.data?.message ||
//           "Cannot reach the backend. Check that the server is running."
//       );
//     } finally {
//       setLoading(false);
//     }
//   };

//   return (
//     <div
//       style={{
//         minHeight: "100vh",
//         display: "flex",
//         alignItems: "center",
//         justifyContent: "center",
//         background: "#f0f2f5",
//       }}
//     >
//       <Card style={{ width: 380 }}>
//         <div style={{ textAlign: "center", marginBottom: 12 }}>
//           <img
//             src="/scrapwala-logo.png"
//             alt="ScrapWala"
//             style={{
//               width: 80,
//               height: 80,
//               borderRadius: "50%",
//               objectFit: "contain",
//             }}
//           />
//         </div>
//         <Typography.Title level={3} style={{ textAlign: "center", marginTop: 0 }}>
//           ScrapWala Admin Login
//         </Typography.Title>
//         <Form layout="vertical" onFinish={onFinish}>
//           <Form.Item
//             name="email"
//             label="Email Address"
//             rules={[
//               { required: true, message: "Email is required" },
//               { type: "email", message: "Enter a valid email" },
//             ]}
//           >
//             <Input prefix={<MailOutlined />} placeholder="admin@example.com" />
//           </Form.Item>
//           <Form.Item
//             name="pin"
//             label="PIN"
//             rules={[{ required: true, message: "PIN is required" }]}
//           >
//             <Input.Password prefix={<LockOutlined />} placeholder="PIN" />
//           </Form.Item>
//           <Button type="primary" htmlType="submit" block loading={loading}>
//             Login
//           </Button>
//         </Form>
//       </Card>
//     </div>
//   );
// }

import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";

export default function LoginPage() {
  const { login, isLoggedIn } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (isLoggedIn) return <Navigate to="/" replace />;

  const handlePinChange = (value: string) => {
    // Allow numbers only, maximum 6 digits
    const digitsOnly = value.replace(/\D/g, "").slice(0, 6);
    setPin(digitsOnly);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    if (pin.length !== 6) {
      setError("Please enter a 6-digit PIN.");
      return;
    }

    setLoading(true);
    try {
      await login(cleanEmail, pin);
      navigate("/", { replace: true });
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          "Cannot reach the backend. Check that the server is running."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#f6f9f7",
        padding: "20px",
      }}
    >
      <div style={{ width: "100%", maxWidth: "420px" }}>
        <div style={{ textAlign: "center", marginBottom: "12px" }}>
          <img
            src="/scrapwala-logo.png"
            alt="ScrapWala"
            style={{
              width: "72px",
              height: "72px",
              borderRadius: "50%",
              objectFit: "contain",
              margin: "0 auto",
            }}
          />
        </div>

        <h1
          style={{
            textAlign: "center",
            color: "#1b7f4b",
            fontSize: "2rem",
            marginBottom: "4px",
          }}
        >
          Admin Login
        </h1>
        <p
          style={{
            textAlign: "center",
            color: "#52606d",
            fontSize: "0.9rem",
            marginBottom: "24px",
          }}
        >
          ScrapWala • Admin Access Only
        </p>

        <form
          onSubmit={handleSubmit}
          style={{
            background: "#ffffff",
            border: "1px solid #d9e2ec",
            borderRadius: "10px",
            padding: "24px",
          }}
        >
          <div style={{ marginBottom: "16px" }}>
            <label
              htmlFor="admin-email"
              style={{ display: "block", fontWeight: 600, marginBottom: "6px" }}
            >
              Email Address
            </label>
            <input
              id="admin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              required
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "6px",
                border: "1px solid #d9e2ec",
                fontSize: "1rem",
              }}
            />
          </div>

          <div style={{ marginBottom: "16px" }}>
            <label
              htmlFor="admin-pin"
              style={{ display: "block", fontWeight: 600, marginBottom: "6px" }}
            >
              6-Digit PIN
            </label>
            <input
              id="admin-pin"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => handlePinChange(e.target.value)}
              placeholder="••••••"
              maxLength={6}
              required
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "6px",
                border: "1px solid #d9e2ec",
                fontSize: "1rem",
                letterSpacing: "4px",
              }}
            />
          </div>

          {error && (
            <p style={{ color: "#c0392b", marginBottom: "12px", fontSize: "0.9rem" }}>
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: "100%",
              background: "#1b7f4b",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              padding: "12px 24px",
              fontSize: "1rem",
              fontWeight: 600,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.8 : 1,
            }}
          >
            {loading ? "Logging in..." : "Login"}
          </button>
        </form>
      </div>
    </main>
  );
}