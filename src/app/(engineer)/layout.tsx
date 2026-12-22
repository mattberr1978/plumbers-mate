/** Gary's app shell: soft warm grey background, the phone's own font at 17px, van-slate ink. */
export default function EngineerLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-enamel font-app text-[17px] text-van">{children}</div>;
}
