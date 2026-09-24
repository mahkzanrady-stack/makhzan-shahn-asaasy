import { createFileRoute } from "@tanstack/react-router";
import { AgentPickerPage } from "@/components/agent-picker-page";

export const Route = createFileRoute("/_authenticated/returns")({
  head: () => ({ meta: [{ title: "المرتجعات | dafter" }, { name: "description", content: "تسجيل مرتجعات المناديب." }] }),
  component: () => <AgentPickerPage mode="returns" />,
});
