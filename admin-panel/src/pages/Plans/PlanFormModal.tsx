import { useEffect, useState } from "react";
import { Checkbox, Col, Form, Input, InputNumber, Modal, Row, message } from "antd";
import { createPlan, updatePlan } from "../../api/plans.api";
import type { Plan, PlanFeature, PlanFormValues } from "../../api/plans.api";

interface Props {
  open: boolean;
  plan: Plan | null; // null = new plan
  features: PlanFeature[];
  onClose: () => void;
  onSaved: () => void;
}

export default function PlanFormModal({ open, plan, features, onClose, onSaved }: Props) {
  const [form] = Form.useForm<PlanFormValues>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (plan) {
      form.setFieldsValue({
        name: plan.name,
        description: plan.description ?? "",
        price: plan.price,
        durationDays: plan.durationDays,
        activeOfferLimit: plan.activeOfferLimit,
        photosPerOffer: plan.photosPerOffer,
        offerValidityOptions: plan.offerValidityOptions,
        contactsPerMonth: plan.contactsPerMonth,
        features: plan.features,
      });
    } else {
      form.resetFields();
      form.setFieldsValue({
        description: "",
        price: 0,
        durationDays: 30,
        activeOfferLimit: 0,
        photosPerOffer: 0,
        offerValidityOptions: "7,15,30",
        contactsPerMonth: 0,
        features: {},
      });
    }
  }, [open, plan, form]);

  const save = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);
      // make sure every checkbox is sent as true or false
      const ticks: Record<string, boolean> = {};
      features.forEach((f) => {
        ticks[f.key] = values.features?.[f.key] === true;
      });
      const body = { ...values, features: ticks };
      if (plan) await updatePlan(plan.id, body);
      else await createPlan(body);
      message.success(plan ? "Plan updated." : "Plan created.");
      onSaved();
      onClose();
    } catch (err: any) {
      if (err?.errorFields) return; // inline validation
      message.error(
        err?.response?.data?.message || err?.response?.data?.error || "Could not save the plan."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={plan ? `Edit plan: ${plan.name}` : "New plan"}
      open={open}
      onOk={save}
      onCancel={onClose}
      okText={plan ? "Save changes" : "Create plan"}
      confirmLoading={saving}
      width={640}
      forceRender
    >
      <Form form={form} layout="vertical">
        <Form.Item name="name" label="Plan name" rules={[{ required: true, message: "Enter the name" }]}>
          <Input maxLength={60} />
        </Form.Item>
        <Form.Item name="description" label="Description (optional)">
          <Input.TextArea rows={2} maxLength={255} />
        </Form.Item>
        <Row gutter={12}>
          <Col span={12}>
            <Form.Item name="price" label="Price (₹)" rules={[{ required: true, message: "Required" }]}>
              <InputNumber min={0} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="durationDays" label="Duration (days)" rules={[{ required: true, message: "Required" }]}>
              <InputNumber min={1} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="activeOfferLimit" label="Active offer limit">
              <InputNumber min={0} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="photosPerOffer" label="Photos per offer">
              <InputNumber min={0} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="contactsPerMonth" label="Contacts per month">
              <InputNumber min={0} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item name="offerValidityOptions" label="Offer validity options (days, comma separated)">
              <Input placeholder="7,15,30" />
            </Form.Item>
          </Col>
        </Row>

        <div style={{ fontWeight: 600, marginBottom: 8 }}>Features</div>
        <Row gutter={[8, 8]}>
          {features.map((f) => (
            <Col span={12} key={f.key}>
              <Form.Item name={["features", f.key]} valuePropName="checked" style={{ marginBottom: 0 }}>
                <Checkbox>{f.label}</Checkbox>
              </Form.Item>
            </Col>
          ))}
        </Row>
      </Form>
    </Modal>
  );
}