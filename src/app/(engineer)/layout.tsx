/** Gary's app shell: enamel background, legible body face, van-slate ink. */
export default function EngineerLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-enamel font-app text-van">{children}</div>;
}
