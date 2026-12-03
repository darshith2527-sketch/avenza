/** Orients the user: which way the screen is. Pure CSS, no image. */
export default function ScreenIndicator({ label = 'Screen' }: { label?: string }) {
  return (
    <div className="mx-auto mb-6 w-full max-w-xl text-center">
      <div aria-hidden="true" className="mx-auto h-2 w-full rounded-[50%] border-t-4 border-slate-400" />
      <p className="mt-1 text-xs font-medium uppercase tracking-[0.3em] text-slate-600">{label} this way</p>
    </div>
  );
}
