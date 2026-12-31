"use client";

import { useState } from "react";
import { DoorClosed } from "lucide-react";
import { toast } from "sonner";
import { useAsync } from "@/hooks/use-async";
import { accountService } from "@/services/account.service";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDateTime } from "@/lib/format";

/**
 * Shop owners can't delete their account themselves: they send a message to the platform, and an admin closes it
 * once orders, payments and refunds are settled.
 */
export function CloseAccountRequest() {
  const { data: requests, setData, reload } = useAsync(() => accountService.myRequests(), []);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const open = requests?.find((r) => r.status === "open");
  const last = requests?.find((r) => r.status !== "open");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (message.trim().length < 10) return void toast.error("Tell the platform briefly why (at least 10 characters)");
    setBusy(true);
    try {
      await accountService.requestClosure(message.trim());
      setMessage("");
      toast.success("Request sent. The platform will contact you.");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the request");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-destructive/30 p-6">
      <div className="flex items-center gap-3 border-b pb-3">
        <div className="rounded-xl bg-destructive/10 p-2 text-destructive"><DoorClosed className="h-5 w-5" /></div>
        <div>
          <h2 className="font-display text-base font-semibold text-destructive">Close my account</h2>
          <p className="text-xs text-muted-foreground">
            Send a request to the platform. Your shop is closed once unfinished orders, pending payments and refunds are settled.
            Your personal details are then erased; past orders stay in the records.
          </p>
        </div>
      </div>

      {open ? (
        <div className="mt-4 space-y-2 text-sm">
          <p className="flex items-center gap-2">Request sent {formatDateTime(open.createdAt)} <StatusBadge status="pending" /></p>
          <p className="rounded-lg bg-muted p-2 text-muted-foreground">{open.message}</p>
          <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
            setBusy(true);
            try { setData(await accountService.withdrawRequest(open.id)); toast.success("Request withdrawn"); }
            catch (err) { toast.error(err instanceof Error ? err.message : "Could not withdraw"); }
            finally { setBusy(false); }
          }}>Withdraw request</Button>
        </div>
      ) : (
        <form className="mt-4 space-y-3" onSubmit={(e) => void send(e)}>
          {last?.status === "declined" ? (
            <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Your last request was declined: {last.resolutionNote}</p>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="closure-message">Message to the platform</Label>
            <Textarea id="closure-message" rows={3} placeholder="e.g. I'm closing my shop at the end of the month." value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <Button variant="outline" className="text-destructive" disabled={busy}>{busy ? "Sending..." : "Send closure request"}</Button>
        </form>
      )}
    </Card>
  );
}
