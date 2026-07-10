interface Props {
  onClick: () => void;
  zIndex?: number;
}

export default function Overlay({ onClick, zIndex }: Props) {
  return <div className="overlay" onClick={onClick} style={zIndex ? { zIndex } : undefined} />;
}
