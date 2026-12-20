"use client";

import { useSession } from "next-auth/react";
import { ChatDrawer } from "@/components/chat/ChatDrawer";

export default function MessagesPage() {
  const { data } = useSession();
  if (!data?.user?.id) return null;
  return (
    <div className="space-y-4">
      <h1 className="display text-3xl font-bold">Messages</h1>
      <ChatDrawer selfId={data.user.id} />
    </div>
  );
}
