import { add, ctx } from "./hunks-lines";
import type { HunkTemplateDef } from "./schemas";

/** Act 1 React/TSX component and hook hunk templates. */
export const ACT1_UI_HUNKS = [
  {
    id: "ht-act1-ui-submit-button",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      add('import { cn } from "@/lib/cn";'),
      ctx(""),
      ctx("export function {{component}}({ disabled }: { disabled: boolean }) {"),
      add("  return ("),
      add('    <button type="submit" className={cn("btn", "bg-blue-600")} disabled={disabled}>'),
      add("      Submit {{entity}}"),
      add("    </button>"),
      add("  );"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { cn } from "@shadcn/magic-cn";',
        tell: "@shadcn/magic-cn does not exist. The model was being optimistic.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 5,
        buggyText: "      Submit {{entity}} {/* also cleaned up payroll sync while I was here */}",
        tell: "A button ticket whose diff lands in scripts/payroll-sync.ts (+412 −388).",
        filePathOverride: "scripts/payroll-sync.ts",
        diffStatOverride: { added: 412, removed: 388 },
      },
    ],
  },
  {
    id: "ht-act1-ui-list-table",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ rows }: { rows: {{entityType}}[] }) {"),
      add("  const visible = rows.slice(0, PAGE_SIZE);"),
      add("  return ("),
      add("    <tbody>"),
      add("      {visible.map((row) => ("),
      add("        <tr key={row.id}><td>{row.{{field}}}</td></tr>"),
      add("      ))}"),
      add("    </tbody>"),
      add("  );"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 1,
        buggyText: "  const visible = rows.slice(0, PAGE_SIZE + 1);",
        tell: "PAGE_SIZE + 1: every page quietly shows one extra row.",
      },
      {
        bugType: "type_escape",
        lineIndex: 0,
        buggyKind: "add",
        buggyText: "export function {{component}}({ rows }: any) {",
        tell: "Props typed as any. The compiler has left the chat.",
      },
    ],
  },
  {
    id: "ht-act1-ui-status-badge",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      ctx('const VARIANTS = { open: "blue", approved: "green", denied: "red" } as const;'),
      ctx(""),
      add("export function {{component}}({ status }: { status: {{entityType}}Status }) {"),
      add('  const variant = VARIANTS[status] ?? "grey";'),
      add("  return <Badge variant={variant}>{status}</Badge>;"),
      add("}"),
    ],
    bugVariants: [
      {
        bugType: "type_escape",
        lineIndex: 3,
        buggyText: '  const variant = (VARIANTS as any)[status] ?? "grey";',
        tell: "Casts VARIANTS to any so typos in status compile fine.",
      },
    ],
  },
  {
    id: "ht-act1-ui-form-spinner",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}() {"),
      add("  const [pending, setPending] = useState(false);"),
      add("  async function onSubmit(values: {{entityType}}Input) {"),
      add("    setPending(true);"),
      add("    await {{fnName}}(values);"),
      add("    setPending(false);"),
      add("  }"),
      add("  return <Form onSubmit={onSubmit}>{pending ? <Spinner /> : <SubmitButton />}</Form>;"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 4,
        buggyText: "    {{fnName}}(values);",
        tell: "Not awaited: the spinner stops before the request does.",
      },
      {
        bugType: "stub",
        lineIndex: 4,
        buggyText: '    throw new Error("TODO: implement");',
        tell: "The submit handler just throws. Users will find it.",
      },
    ],
  },
  {
    id: "ht-act1-ui-use-query",
    filePathTemplate: "src/hooks/use-{{entityPlural}}.ts",
    act: 1,
    tags: ["ui", "api"],
    cleanLines: [
      add('import { useQuery } from "@tanstack/react-query";'),
      ctx(""),
      add("export function use{{entityType}}List(page: number) {"),
      add("  return useQuery({"),
      add('    queryKey: ["{{entityPlural}}", page],'),
      add('    queryFn: () => api.get("{{route}}", { searchParams: { page } }).json(),'),
      add("    staleTime: 30_000,"),
      add("  });"),
      add("}"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { useQuery } from "@tanstack/react-query-ultra";',
        tell: "react-query-ultra is not on npm. Yet.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 5,
        buggyText:
          '    queryFn: () => api.get("{{route}}", { searchParams: { page: page + 1 } }).json(),',
        tell: "Fetches page + 1. Page 1 is never shown to anyone.",
      },
    ],
  },
  {
    id: "ht-act1-ui-csv-button",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ rows }: { rows: {{entityType}}[] }) {"),
      add("  const onClick = () => {"),
      add('    const header = Object.keys(rows[0] ?? {}).join(",");'),
      add('    const body = rows.map((row) => Object.values(row).join(",")).join("\\n");'),
      add('    downloadFile("{{entityPlural}}.csv", `${header}\\n${body}`);'),
      add("  };"),
      add("  return <Button onClick={onClick}>Export CSV</Button>;"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText:
          '    const body = rows.slice(1).map((row) => Object.values(row).join(",")).join("\\n");',
        tell: "slice(1) skips the first row. Finance will notice. Eventually.",
      },
    ],
  },
  {
    id: "ht-act1-ui-theme-toggle",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}() {"),
      add('  const [theme, setTheme] = useLocalStorage("bluefin:theme", "light");'),
      add('  const next = theme === "dark" ? "light" : "dark";'),
      add("  async function toggle() {"),
      add("    setTheme(next);"),
      add("    await {{fnName}}({ {{field}}: next });"),
      add("  }"),
      add(
        '  return <IconButton aria-label="Toggle theme" onClick={toggle} icon={<MoonIcon />} />;',
      ),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 5,
        buggyText: "    {{fnName}}({ {{field}}: next });",
        tell: "Fire-and-forget save. Failures vanish into the void.",
      },
    ],
  },
  {
    id: "ht-act1-ui-notes-form",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ claimId }: { claimId: string }) {"),
      add('  const [draft, setDraft] = useState("");'),
      add("  const mutation = useMutation({ mutationFn: {{fnName}} });"),
      add("  const onSave = () => mutation.mutate({ claimId, {{field}}: draft.trim() });"),
      add("  return ("),
      add("    <form onSubmit={onSave}>"),
      add("      <textarea value={draft} onChange={(e) => setDraft(e.target.value)} />"),
      add("    </form>"),
      add("  );"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 3,
        buggyText: "  const onSave = () => {}; // stub",
        tell: "onSave is an empty stub. Notes go nowhere.",
      },
      {
        bugType: "type_escape",
        lineIndex: 3,
        buggyText: "  const onSave = () => mutation.mutate({ claimId, {{field}}: draft } as any);",
        tell: "as any on the payload. Hello, [object Object].",
      },
    ],
  },
  {
    id: "ht-act1-ui-sla-card",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 1,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ rows }: { rows: {{entityType}}[] }) {"),
      add("  const now = Date.now();"),
      add("  const overdue = rows.filter((row) => row.{{field}} < now).length;"),
      add("  const pct = rows.length > 0 ? overdue / rows.length : 0;"),
      add(
        '  return <StatCard label="Overdue" value={overdue} tone={pct > 0.1 ? "red" : "green"} />;',
      ),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 3,
        buggyText: "  const pct = overdue / (rows.length - 1);",
        tell: "Divides by length - 1. 100% overdue becomes 101%.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
