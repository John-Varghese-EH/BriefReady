export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icon.svg"
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0 rounded-[7px]"
    />
  );
}
