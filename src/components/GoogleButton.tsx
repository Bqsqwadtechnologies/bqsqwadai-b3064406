import { Button } from "@/components/ui/button";

export function GoogleButton({
  onClick,
  disabled,
  label,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <Button
      type="button"
      variant="silver"
      size="lg"
      className="w-full"
      onClick={onClick}
      disabled={disabled}
    >
      <img src="/google-g.svg" alt="" aria-hidden="true" className="mr-2 size-5" />
      {label}
    </Button>
  );
}
