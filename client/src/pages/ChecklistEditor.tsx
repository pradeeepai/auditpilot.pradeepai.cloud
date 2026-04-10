import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, ToggleLeft, ToggleRight, Search, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { ChecklistItem } from "@shared/schema";
import { cn } from "@/lib/utils";

const itemSchema = z.object({
  category: z.string().min(1),
  title: z.string().min(3, "Title must be at least 3 characters"),
  description: z.string().min(10, "Description must be at least 10 characters"),
  severity: z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]),
  check_key: z.string().min(1, "Check key is required").regex(/^[a-z0-9_]+$/, "Use lowercase letters, numbers, underscores only"),
  remediation_url: z.string().url("Must be a valid URL").optional().or(z.literal("")),
});

type ItemFormData = z.infer<typeof itemSchema>;

const CATEGORIES = ["IAM", "S3", "EC2", "CloudTrail", "VPC", "RDS", "KMS", "Lambda", "CloudWatch"];
const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;

function SeverityBadge({ severity }: { severity: string }) {
  const colorMap: Record<string, string> = {
    CRITICAL: "var(--color-status-red)",
    HIGH: "var(--color-status-yellow)",
    MEDIUM: "var(--color-status-blue)",
    LOW: "var(--color-status-gray)",
  };
  return (
    <span
      className="mono text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded-full"
      style={{
        color: colorMap[severity],
        background: `color-mix(in srgb, ${colorMap[severity]} 10%, transparent)`,
      }}
    >
      {severity}
    </span>
  );
}

function ItemFormDialog({
  open,
  onClose,
  item,
}: {
  open: boolean;
  onClose: () => void;
  item?: ChecklistItem | null;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const form = useForm<ItemFormData>({
    resolver: zodResolver(itemSchema),
    defaultValues: {
      category: item?.category ?? "IAM",
      title: item?.title ?? "",
      description: item?.description ?? "",
      severity: (item?.severity as any) ?? "MEDIUM",
      check_key: item?.check_key ?? "",
      remediation_url: item?.remediation_url ?? "",
    },
  });

  const mutation = useMutation({
    mutationFn: (data: ItemFormData) => {
      const payload = { ...data, enabled: true, sort_order: 99 };
      if (item) {
        return apiRequest(`/api/checklist/${item.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      }
      return apiRequest("/api/checklist", { method: "POST", body: JSON.stringify(payload) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/checklist"] });
      toast({ title: item ? "Check updated" : "Check created" });
      onClose();
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{item ? "Edit Check" : "Add New Check"}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(d => mutation.mutate(d))} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <FormField control={form.control} name="category" render={({ field }) => (
                <FormItem>
                  <FormLabel style={{ color: "var(--color-text-secondary)" }}>Category</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="severity" render={({ field }) => (
                <FormItem>
                  <FormLabel style={{ color: "var(--color-text-secondary)" }}>Severity</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {SEVERITIES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            </div>
            <FormField control={form.control} name="title" render={({ field }) => (
              <FormItem>
                <FormLabel style={{ color: "var(--color-text-secondary)" }}>Title</FormLabel>
                <FormControl>
                  <input {...field} placeholder="Root account MFA enabled" className="surface-input" data-testid="input-check-title" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="check_key" render={({ field }) => (
              <FormItem>
                <FormLabel style={{ color: "var(--color-text-secondary)" }}>
                  Check Key <span style={{ color: "var(--color-text-muted)" }} className="font-normal">(unique identifier)</span>
                </FormLabel>
                <FormControl>
                  <input {...field} placeholder="iam_root_mfa" className="surface-input mono" data-testid="input-check-key" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem>
                <FormLabel style={{ color: "var(--color-text-secondary)" }}>Description</FormLabel>
                <FormControl>
                  <textarea {...field} placeholder="Describe what this check verifies and why it matters…" rows={2} className="surface-input" style={{ minHeight: "80px", resize: "vertical" }} data-testid="input-check-desc" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="remediation_url" render={({ field }) => (
              <FormItem>
                <FormLabel style={{ color: "var(--color-text-secondary)" }}>
                  Remediation URL <span style={{ color: "var(--color-text-muted)" }} className="font-normal">(optional)</span>
                </FormLabel>
                <FormControl>
                  <input {...field} placeholder="https://docs.aws.amazon.com/…" className="surface-input" data-testid="input-remediation-url" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <DialogFooter className="gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-lg text-sm border transition-all duration-160"
                style={{
                  background: "transparent",
                  color: "var(--color-text-primary)",
                  borderColor: "var(--color-border-subtle)",
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={mutation.isPending}
                className="min-h-[40px] px-5 rounded-lg text-sm font-medium transition-all duration-160 disabled:opacity-50"
                style={{
                  background: "var(--color-accent)",
                  color: "var(--color-accent-fg)",
                  border: "1px solid var(--color-accent)",
                }}
                data-testid="btn-save-check"
              >
                {mutation.isPending ? "Saving…" : item ? "Save Changes" : "Add Check"}
              </button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

export default function ChecklistEditor() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState("All");
  const [editItem, setEditItem] = useState<ChecklistItem | null>(null);
  const [showDialog, setShowDialog] = useState(false);
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set(CATEGORIES));

  const { data: checklist, isLoading } = useQuery<ChecklistItem[]>({
    queryKey: ["/api/checklist"],
    queryFn: () => apiRequest("/api/checklist"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      apiRequest(`/api/checklist/${id}/toggle`, { method: "PATCH", body: JSON.stringify({ enabled }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/checklist"] }),
    onError: () => toast({ title: "Failed to toggle", variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiRequest(`/api/checklist/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/checklist"] });
      toast({ title: "Check deleted" });
    },
    onError: () => toast({ title: "Failed to delete", variant: "destructive" }),
  });

  const filtered = (checklist ?? []).filter(item => {
    const matchSearch = !search || item.title.toLowerCase().includes(search.toLowerCase()) || item.check_key.toLowerCase().includes(search.toLowerCase());
    const matchCat = filterCat === "All" || item.category === filterCat;
    return matchSearch && matchCat;
  });

  const byCategory = CATEGORIES.reduce((acc, cat) => {
    const items = filtered.filter(i => i.category === cat);
    if (items.length > 0) acc[cat] = items;
    return acc;
  }, {} as Record<string, ChecklistItem[]>);

  const enabledCount = (checklist ?? []).filter(c => c.enabled).length;

  const toggleCategory = (cat: string) => {
    setExpandedCats(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  return (
    <main className="p-8 overflow-y-auto">
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="font-display text-3xl" style={{ color: "var(--color-text-primary)" }}>Compliance Checklist</h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-text-muted)" }}>
            {enabledCount} of {checklist?.length ?? 0} checks enabled
          </p>
        </div>
        <button
          className="flex items-center gap-2 min-h-[38px] px-4 rounded-lg text-sm font-medium transition-all duration-160"
          style={{
            background: "var(--color-accent)",
            color: "var(--color-accent-fg)",
            border: "1px solid var(--color-accent)",
          }}
          onClick={() => { setEditItem(null); setShowDialog(true); }}
          data-testid="btn-add-check"
        >
          <Plus size={14} />
          Add Check
        </button>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-6">
        <div className="relative flex-1 max-w-xs">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--color-text-muted)" }} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search checks…"
            className="surface-input pl-8 text-sm"
            style={{ height: "36px", padding: "0 0.85rem 0 2rem" }}
            data-testid="input-search-checklist"
          />
        </div>
        <div className="flex items-center gap-1">
          {["All", ...CATEGORIES].map(cat => (
            <button
              key={cat}
              onClick={() => setFilterCat(cat)}
              className="text-xs px-2.5 py-1.5 rounded-lg transition-all duration-160"
              style={{
                color: filterCat === cat ? "var(--color-accent)" : "var(--color-text-muted)",
                background: filterCat === cat ? "var(--color-bg-active)" : "transparent",
                fontWeight: filterCat === cat ? 500 : 400,
              }}
              data-testid={`filter-${cat}`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12 rounded-lg" />)}
        </div>
      ) : (
        <div className="space-y-4">
          {Object.entries(byCategory).map(([cat, items]) => (
            <div key={cat} className="surface-card overflow-hidden">
              <button
                className="w-full flex items-center justify-between px-5 py-3.5 transition-colors"
                onClick={() => toggleCategory(cat)}
                data-testid={`category-header-${cat}`}
              >
                <div className="flex items-center gap-3">
                  <span className="font-display text-base" style={{ color: "var(--color-text-primary)" }}>{cat}</span>
                  <span className="tag-badge">{items.filter(i => i.enabled).length}/{items.length}</span>
                </div>
                <ChevronDown
                  size={14}
                  className={cn("transition-transform", expandedCats.has(cat) ? "" : "-rotate-90")}
                  style={{ color: "var(--color-text-muted)" }}
                />
              </button>

              {expandedCats.has(cat) && (
                <div style={{ borderTop: "1px solid var(--color-border-subtle)" }}>
                  {items.map((item, idx) => (
                    <div
                      key={item.id}
                      className={cn("flex items-center gap-3 px-5 py-3 transition-all duration-160",
                        !item.enabled && "opacity-45"
                      )}
                      style={{
                        borderBottom: idx < items.length - 1 ? "1px solid var(--color-border-subtle)" : "none",
                      }}
                      data-testid={`checklist-item-${item.id}`}
                    >
                      {/* Toggle */}
                      <button
                        onClick={() => toggleMutation.mutate({ id: item.id, enabled: !item.enabled })}
                        className="flex-shrink-0 transition-colors"
                        style={{ color: item.enabled ? "var(--color-accent)" : "var(--color-text-muted)" }}
                        data-testid={`toggle-${item.id}`}
                      >
                        {item.enabled ? <ToggleRight size={20} /> : <ToggleLeft size={20} />}
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium" style={{ color: "var(--color-text-primary)" }}>{item.title}</span>
                          <SeverityBadge severity={item.severity} />
                        </div>
                        <div className="text-xs mt-0.5 truncate mono" style={{ color: "var(--color-text-muted)" }}>{item.check_key}</div>
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          className="p-1.5 rounded-md transition-colors"
                          style={{ color: "var(--color-text-muted)" }}
                          onClick={() => { setEditItem(item); setShowDialog(true); }}
                          data-testid={`edit-${item.id}`}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          className="p-1.5 rounded-md transition-colors"
                          style={{ color: "var(--color-text-muted)" }}
                          onClick={() => deleteMutation.mutate(item.id)}
                          data-testid={`delete-${item.id}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showDialog && (
        <ItemFormDialog
          key={editItem?.id ?? "new"}
          open={showDialog}
          onClose={() => { setShowDialog(false); setEditItem(null); }}
          item={editItem}
        />
      )}
    </main>
  );
}
