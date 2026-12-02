export default function Banner({ type = 'info', children }) {
  if (!children) return null;
  return <div className={`banner banner-${type}`}>{children}</div>;
}
