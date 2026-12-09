import { Tag } from "antd";

const colors: Record<string, string> = {
  PRO: "gold",
  FREE: "default",
  ACTIVE: "green",
  REMOVED: "red",
  VERIFIED: "blue",
  UNVERIFIED: "default",
};

export default function StatusTag({ value }: { value: string }) {
  return <Tag color={colors[value] || "default"}>{value}</Tag>;
}