import { add, ctx } from "../hunks-lines";
import type { HunkTemplateDef } from "../schemas";

/** Act 3 React/TSX hunk templates for Sprout, the consumer plant-care app. */
export const ACT3_UI_HUNKS = [
  {
    id: "ht-act3-ui-plant-card",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 3,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ {{entity}} }: { {{entity}}: {{entityType}} }) {"),
      add("  const { nickname, photoUrl, species } = {{entity}};"),
      add("  const thirsty = daysSince({{entity}}.lastWatered) >= {{entity}}.intervalDays;"),
      add("  return ("),
      add('    <article className="plant-card" data-thirsty={thirsty}>'),
      add('      <img src={photoUrl} alt={nickname} loading="lazy" />'),
      add('      <h3>{nickname}</h3> <p>{species?.commonName ?? "Mystery plant"}</p>'),
      add("    </article>"),
      add("  );"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText: "  const thirsty = daysSince({{entity}}.lastWatered) > {{entity}}.intervalDays;",
        tell: "> instead of >=: the fern is thirsty a full day before the badge admits it.",
      },
      {
        bugType: "null_check",
        lineIndex: 6,
        buggyText: "      <h3>{nickname}</h3> <p>{species.commonName}</p>",
        tell: "species is null until the scanner identifies it. Every new plant crashes the grid.",
      },
    ],
  },
  {
    id: "ht-act3-ui-water-button",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 3,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ id }: { id: string }) {"),
      add("  const queryClient = useQueryClient();"),
      add("  const water = useMutation({"),
      add("    mutationFn: () => {{fnName}}(id),"),
      add(
        '    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["{{entityPlural}}"] }),',
      ),
      add("  });"),
      add(
        "  return <Button onClick={() => water.mutate()} disabled={water.isPending}>Water</Button>;",
      ),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 3,
        buggyText: "    mutationFn: async () => ({ ok: true }), // backend lands tomorrow",
        tell: "The Water button waters nothing. The plants die gracefully; the reviews don't.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 4,
        buggyText: "    onSuccess: () => queryClient.clear(), // + rewrote onboarding",
        tell: "A button tweak whose diff header says src/onboarding/flow.tsx (+821 −790).",
        filePathOverride: "src/onboarding/flow.tsx",
        diffStatOverride: { added: 821, removed: 790 },
      },
    ],
  },
  {
    id: "ht-act3-ui-live-users-graph",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 3,
    tags: ["ui"],
    cleanLines: [
      add('import { Sparkline } from "@/components/charts/sparkline";'),
      ctx(""),
      ctx("export function {{component}}() {"),
      add('  const points = useLiveSeries("{{route}}", { windowSec: 300 });'),
      add("  const latest = points.at(-1)?.value ?? 0;"),
      add("  return ("),
      add("    <Card title={`${formatCompact(latest)} live`}>"),
      add("      <Sparkline points={points} />"),
      add("    </Card>"),
      add("  );"),
    ],
    bugVariants: [
      {
        bugType: "hallucinated_import",
        lineIndex: 0,
        buggyText: 'import { Sparkline } from "react-sparkline-pro-max";',
        tell: "react-sparkline-pro-max is not a package. It is a mood.",
      },
      {
        bugType: "off_by_one",
        lineIndex: 4,
        buggyText: "  const latest = points[points.length]?.value ?? 0;",
        tell: "points[length] is always undefined. Live users: 0. Priya refreshes harder.",
      },
      {
        bugType: "null_check",
        lineIndex: 4,
        buggyText: "  const latest = points.at(-1).value;",
        tell: "at(-1) is undefined before the first tick. The dashboard crashes on load.",
      },
    ],
  },
  {
    id: "ht-act3-ui-sunlight-meter",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 3,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ score }: { score: number }) {"),
      add("  const clamped = Math.min(Math.max(score, 0), 10);"),
      add(
        "  const suns = Array.from({ length: Math.round(clamped / 2) }, (_, i) => <SunIcon key={i} />);",
      ),
      add('  return <Meter label="Sunlight" value={clamped} max={10}>{suns}</Meter>;'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "off_by_one",
        lineIndex: 2,
        buggyText:
          "  const suns = Array.from({ length: Math.round(clamped / 2) + 1 }, (_, i) => <SunIcon key={i} />);",
        tell: "Six suns on a five-sun scale. Even the cactus in the closet gets one.",
      },
      {
        bugType: "type_escape",
        lineIndex: 0,
        buggyKind: "add",
        buggyText: "export function {{component}}({ score }: any) {",
        tell: "Props typed as any. score arrives as the string '7' and Math.min shrugs.",
      },
    ],
  },
  {
    id: "ht-act3-ui-streak-flame",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 3,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ waterings }: { waterings: readonly Date[] }) {"),
      add("  const streak = countConsecutiveDays(waterings, today());"),
      add("  if (streak === 0) return null;"),
      add('  return <Badge tone="orange">{streak}-day streak</Badge>;'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 1,
        buggyText: "  const streak = 7; // fake it for the App Store screenshots",
        tell: "Everyone has a 7-day streak. Engagement metrics have never looked better.",
      },
      {
        bugType: "agent_wandered",
        lineIndex: 3,
        buggyText: '  return <Badge tone="orange">{streak}</Badge>; // + redid the paywall',
        tell: "A streak-badge diff that rewrote src/billing/paywall.tsx (+266 −240).",
        filePathOverride: "src/billing/paywall.tsx",
        diffStatOverride: { added: 266, removed: 240 },
      },
    ],
  },
  {
    id: "ht-act3-ui-paywall-sheet",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 3,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}({ onClose }: { onClose: () => void }) {"),
      add(
        '  const checkout = useMutation({ mutationFn: () => {{fnName}}({ plan: "plus_monthly" }) });',
      ),
      add("  async function upgrade() {"),
      add("    const { url } = await checkout.mutateAsync();"),
      add("    window.location.assign(url);"),
      add("  }"),
      add('  return <Sheet onClose={onClose} cta="Get Sprout+ for $4.99/mo" onCta={upgrade} />;'),
      ctx("}"),
    ],
    bugVariants: [
      {
        bugType: "missing_await",
        lineIndex: 3,
        buggyText: "    const { url } = checkout.mutateAsync();",
        tell: "Destructures url off a Promise. Checkout redirects to /undefined.",
      },
      {
        bugType: "hardcoded_secret",
        lineIndex: 1,
        buggyText:
          '  const checkout = useMutation({ mutationFn: () => createCheckout("sk_live_demo_77aa") });',
        tell: "A live payments key in a React component. It ships in the bundle to every user.",
      },
    ],
  },
  {
    id: "ht-act3-ui-waitlist-form",
    filePathTemplate: "src/components/{{component}}.tsx",
    act: 3,
    tags: ["ui"],
    cleanLines: [
      ctx("export function {{component}}() {"),
      add('  const [email, setEmail] = useState("");'),
      add("  const join = useMutation({ mutationFn: {{fnName}} });"),
      add("  const onSubmit = (event: FormEvent) => {"),
      add("    event.preventDefault();"),
      add('    join.mutate({ email: email.trim().toLowerCase(), source: "landing" });'),
      add("  };"),
      add("  return <EmailForm value={email} onChange={setEmail} onSubmit={onSubmit} />;"),
    ],
    bugVariants: [
      {
        bugType: "stub",
        lineIndex: 5,
        buggyText: '    console.log("joined!", email);',
        tell: "The waitlist is a console.log. 2,000 signups, zero rows.",
      },
      {
        bugType: "type_escape",
        lineIndex: 3,
        buggyText: "  const onSubmit = (event: any) => {",
        tell: "event: any. Theo copied this from Act 1 you, line for line.",
      },
    ],
  },
] as const satisfies readonly HunkTemplateDef[];
