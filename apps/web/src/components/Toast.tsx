type ToastProps = {
  message: string | null;
  onDismiss: () => void;
};

export function Toast({ message, onDismiss }: ToastProps) {
  if (!message) return null;
  return (
    <button type="button" className="toast" onClick={onDismiss}>
      {message}
    </button>
  );
}
