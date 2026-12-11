import { useState } from "react";
import {
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Radio,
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
  createNews,
  deleteNews,
  fetchNews,
  setNewsStatus,
  updateNews,
} from "../../api/news.api";
import type { News, NewsFormValues } from "../../api/news.api";

const CATEGORIES = ["Prices", "Policy", "Market", "General"];

const CATEGORY_COLORS: Record<string, string> = {
  Prices: "green",
  Policy: "blue",
  Market: "orange",
  General: "default",
};

const errText = (err: any) =>
  err?.response?.data?.message || err?.response?.data?.error || "Action failed.";

const daysLeft = (createdAt: string) => {
  const ageDays = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86400000);
  return Math.max(0, 30 - ageDays);
};

export default function NewsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["admin-news"],
    queryFn: fetchNews,
  });

  const [tab, setTab] = useState("published");
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<NewsFormValues>();

  const items = data ?? [];
  const publishedCount = items.filter((n) => n.status === "published").length;
  const hiddenCount = items.filter((n) => n.status === "hidden").length;
  const shown = items.filter((n) => (tab === "all" ? true : n.status === tab));

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin-news"] });

  const openNew = () => {
    setEditId(null);
    form.resetFields();
    form.setFieldsValue({ category: "General", sourceName: "", link: "" });
    setFormOpen(true);
  };

  const openEdit = (n: News) => {
    setEditId(n.id);
    form.setFieldsValue({
      title: n.title,
      body: n.body,
      category: n.category,
      sourceName: n.sourceName ?? "",
      link: n.link ?? "",
    });
    setFormOpen(true);
  };

  const save = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      if (editId === null) await createNews(values);
      else await updateNews(editId, values);
      message.success(editId === null ? "News posted." : "News updated.");
      setFormOpen(false);
      refresh();
    } catch (err: any) {
      if (err?.errorFields) return; // inline validation
      message.error(errText(err));
    } finally {
      setSaving(false);
    }
  };

  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      message.success(success);
    } catch (err) {
      message.error(errText(err));
    } finally {
      refresh();
    }
  };

  const columns: ColumnsType<News> = [
    {
      title: "News",
      width: 420,
      render: (_, n) => (
        <div>
          <div style={{ fontWeight: 600 }}>{n.title}</div>
          <div
            style={{
              color: "#666",
              marginTop: 4,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {n.body}
          </div>
        </div>
      ),
    },
    {
      title: "Category",
      render: (_, n) => <Tag color={CATEGORY_COLORS[n.category] ?? "default"}>{n.category.toUpperCase()}</Tag>,
    },
    {
      title: "Source / Link",
      render: (_, n) => (
        <div style={{ fontSize: 12 }}>
          <div>{n.sourceName || "-"}</div>
          {n.link ? (
            <a href={n.link} target="_blank" rel="noreferrer">
              Open link
            </a>
          ) : (
            <span style={{ color: "#aaa" }}>No link</span>
          )}
        </div>
      ),
    },
    {
      title: "Status",
      render: (_, n) =>
        n.status === "published" ? <Tag color="green">PUBLISHED</Tag> : <Tag color="orange">HIDDEN</Tag>,
    },
    {
      title: "Posted",
      render: (_, n) => (
        <div style={{ fontSize: 12 }}>
          <div>{new Date(n.createdAt).toLocaleString()}</div>
          <div style={{ color: "#888" }}>Deletes in {daysLeft(n.createdAt)} day(s)</div>
        </div>
      ),
    },
    {
      title: "Actions",
      fixed: "right",
      width: 230,
      render: (_, n) => (
        <Space size={4} wrap>
          <Button size="small" onClick={() => openEdit(n)}>
            Edit
          </Button>
          <Button
            size="small"
            onClick={() =>
              run(
                () => setNewsStatus(n.id, n.status === "published" ? "hidden" : "published"),
                n.status === "published" ? "News hidden." : "News is live again."
              )
            }
          >
            {n.status === "published" ? "Hide" : "Unhide"}
          </Button>
          <Popconfirm
            title="Delete this news permanently? This cannot be undone."
            onConfirm={() => run(() => deleteNews(n.id), "News deleted.")}
          >
            <Button size="small" danger>
              Delete
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Space style={{ width: "100%", justifyContent: "space-between", marginBottom: 16 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          News
        </Typography.Title>
        <Space>
          <Button onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>
          <Button type="primary" onClick={openNew}>
            + Post news
          </Button>
        </Space>
      </Space>

      {isError && (
        <Typography.Text type="danger">
          Could not load news. Check that the backend is running.
        </Typography.Text>
      )}

      <Card>
        <Typography.Paragraph type="secondary">
          News is deleted automatically 30 days after it is posted.
        </Typography.Paragraph>
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            { key: "published", label: `Published (${publishedCount})` },
            { key: "hidden", label: `Hidden (${hiddenCount})` },
            { key: "all", label: "All" },
          ]}
        />
        <Table
          rowKey="id"
          loading={isLoading}
          columns={columns}
          dataSource={shown}
          scroll={{ x: 1100 }}
          pagination={{ pageSize: 10 }}
        />
      </Card>

      <Modal
        title={editId === null ? "Post news" : "Edit news"}
        open={formOpen}
        onOk={save}
        onCancel={() => setFormOpen(false)}
        okText={editId === null ? "Post news" : "Save changes"}
        confirmLoading={saving}
        width={640}
        forceRender
      >
        <Form form={form} layout="vertical">
          <Form.Item
            name="title"
            label="Title"
            rules={[{ required: true, min: 3, max: 150, message: "Title must be 3 to 150 characters" }]}
          >
            <Input maxLength={150} placeholder="e.g. PET scrap rates rise this week" />
          </Form.Item>
          <Form.Item name="category" label="Category">
            <Radio.Group>
              {CATEGORIES.map((c) => (
                <Radio.Button key={c} value={c}>
                  {c}
                </Radio.Button>
              ))}
            </Radio.Group>
          </Form.Item>
          <Form.Item
            name="body"
            label="News text (write a short summary in your own words)"
            rules={[{ required: true, min: 10, max: 5000, message: "News text must be 10 to 5000 characters" }]}
          >
            <Input.TextArea rows={6} maxLength={5000} showCount />
          </Form.Item>
          <Form.Item name="sourceName" label="Source name (optional)">
            <Input maxLength={80} placeholder="e.g. Economic Times" />
          </Form.Item>
          <Form.Item
            name="link"
            label="Link to full article (optional)"
            rules={[{ pattern: /^https?:\/\/\S+$/i, message: "Link must start with http:// or https://" }]}
          >
            <Input maxLength={500} placeholder="https://..." />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}